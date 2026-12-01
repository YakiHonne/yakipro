import { NDKEvent, NDKRelaySet } from "@nostr-dev-kit/ndk";
import { verifyEvent } from "nostr-tools";
import axios from "axios";
import { ndkInstance, relaysOnPlatform } from "@/Helpers/NDKInstance";
import { getSubData } from "@/Helpers/Helpers";
import { decodeUrlOrAddress, InitEvent } from "@/Helpers/Encryptions";
import { resolvePremiumRelays } from "@/Helpers/PremiumRelays";

export const ZAP_GOAL_KIND = 9041;
export const FREE_ZAP_GOAL_LIMIT = 1_000_000;
export const MAX_GOAL_DESCRIPTION = 300;
export const EMPTY_GOAL = { amount: "", description: "", closedAt: null };

const ARTICLE_KIND = 30023;
const DRAFT_KIND = 30024;
const MAX_SATS = 2_100_000_000_000_000;
const MAX_GOAL_RELAYS = 8;
const PUBLISH_TIMEOUT_MS = 8000;
// How long to keep collecting acceptances once a first relay took the event, so
// one dead relay does not hold the publish open for the whole timeout.
const PUBLISH_GRACE_MS = 1500;
const HEX_64 = /^[0-9a-f]{64}$/;

const normalizeRelay = (url) => {
  try {
    const parsed = new URL(url);
    if (!["wss:", "ws:"].includes(parsed.protocol)) return "";
    return parsed.href.replace(/\/$/, "");
  } catch {
    return "";
  }
};

const uniqueRelays = (relays) => [
  ...new Set((relays || []).map(normalizeRelay).filter(Boolean)),
];

export const getWriteRelays = (userRelays) =>
  (userRelays || [])
    .filter((r) => r?.write !== false)
    .map((r) => (typeof r === "string" ? r : r?.url))
    .filter(Boolean);

export const getGoalTag = (event) =>
  event?.tags?.find((tag) => tag[0] === "goal" && HEX_64.test(tag[1] || "")) ||
  null;

const parseZapGoal = (event) => {
  if (event?.kind !== ZAP_GOAL_KIND || !Array.isArray(event.tags)) return null;
  const find = (name) => event.tags.find((tag) => tag[0] === name);
  const millisats = Number(find("amount")?.[1]);
  if (!Number.isFinite(millisats) || millisats <= 0) return null;
  return {
    id: event.id,
    pubkey: event.pubkey,
    description: event.content || find("summary")?.[1] || "",
    target: Math.floor(millisats / 1000),
    relays: uniqueRelays((find("relays") || []).slice(1)),
  };
};

/* ── Validation ───────────────────────────────────────────────────────────── */

export const sanitizeGoalAmount = (value) =>
  String(value || "")
    .replace(/\D/g, "")
    .replace(/^0+/, "")
    .slice(0, 16);

export const isAboveFreeLimit = (amount, isLimited) =>
  isLimited && Number(sanitizeGoalAmount(amount)) > FREE_ZAP_GOAL_LIMIT;

/** Returns "" when the goal can be published, otherwise the reason. */
export const getGoalError = ({ amount, description, closedAt }, isLimited) => {
  const sats = Number(sanitizeGoalAmount(amount));
  if (!sats || sats > MAX_SATS) return "amount";
  if (isAboveFreeLimit(amount, isLimited)) return "limit";
  if (!description?.trim()) return "description";
  if (closedAt && closedAt <= Math.floor(Date.now() / 1000)) return "closedAt";
  return "";
};

// decodeUrlOrAddress throws on a malformed lnurl.
const getLnurlUrl = (metadata) => {
  for (const address of [metadata?.lud16, metadata?.lud06]) {
    if (typeof address !== "string") continue;
    try {
      const url = decodeUrlOrAddress(address.trim());
      if (url) return url;
    } catch {}
  }
  return "";
};

const lnurlCache = new Map();

/** LNURL-pay metadata of a lightning address, or null when unreachable. */
const getLnurlInfo = (url) => {
  if (!lnurlCache.has(url))
    lnurlCache.set(
      url,
      axios
        .get(url, { timeout: 8000 })
        .then(({ data }) => {
          if (!data || typeof data !== "object") throw new Error("not LNURL");
          return {
            allowsNostr: !!data.allowsNostr && HEX_64.test(data.nostrPubkey || ""),
          };
        })
        .catch(() => {
          lnurlCache.delete(url);
          return null;
        }),
    );
  return lnurlCache.get(url);
};

const fetchProfileContent = async (pubkey) => {
  const { data } = await getSubData({
    filter: [{ kinds: [0], authors: [pubkey] }],
    cacheUsage: "ONLY_RELAY",
    raw: true,
  });
  const latest = data
    .filter((event) => event.pubkey === pubkey)
    .sort((a, b) => b.created_at - a.created_at)[0];
  try {
    return JSON.parse(latest?.content);
  } catch {
    return null;
  }
};

/**
 * "" when the user can receive goal zaps, otherwise "noAddress" or "noZaps".
 * An LNURL that cannot be loaded does not count against the user.
 */
export const getGoalWalletError = async (userMetadata, pubkey) => {
  // The stored profile is empty when its read timed out at login, so an address
  // missing from it is looked up once more before it is reported as missing.
  const url =
    getLnurlUrl(userMetadata) || getLnurlUrl(await fetchProfileContent(pubkey));
  if (!url) return "noAddress";
  const info = await getLnurlInfo(url);
  return info && !info.allowsNostr ? "noZaps" : "";
};

/* ── Reading ──────────────────────────────────────────────────────────────── */

const isVerified = (event) => {
  try {
    return verifyEvent({ ...event });
  } catch {
    return false;
  }
};

const goalsCache = new Map();

// ONLY_RELAY: the NDK cache does not keep signatures, so its copies can't be
// verified.
export const fetchZapGoal = async (goalTag) => {
  const id = goalTag?.[1];
  if (!id) return null;
  if (goalsCache.has(id)) return goalsCache.get(id);
  const userRelays = ndkInstance.explicitRelayUrls || [];
  const { data } = await getSubData({
    filter: [{ ids: [id], kinds: [ZAP_GOAL_KIND] }],
    relayUrls: uniqueRelays([goalTag[2], ...relaysOnPlatform, ...userRelays]),
    cacheUsage: "ONLY_RELAY",
    raw: true,
  });
  const goal = parseZapGoal(
    data.find((event) => event.id === id && isVerified(event)),
  );
  if (goal) goalsCache.set(id, goal);
  return goal;
};

/**
 * The copy whose goal carries over when `post` is republished. The known copy can
 * be older than the one on relays, and a draft can be older than the article it
 * belongs to, so the newest published article decides, then the newest draft.
 * Falls back to `post` when no relay answers.
 */
export const fetchLatestCopy = async (post) => {
  const d = post?.tags?.find((tag) => tag[0] === "d")?.[1];
  if (!d) return post;
  const { data } = await getSubData({
    filter: [
      {
        kinds: [ARTICLE_KIND, DRAFT_KIND],
        authors: [post.pubkey],
        "#d": [d],
      },
    ],
    timeout: 4000,
    cacheUsage: "ONLY_RELAY",
    raw: true,
  });
  const copies = [
    post,
    ...data.filter(
      (event) =>
        event.pubkey === post.pubkey &&
        event.tags.some((tag) => tag[0] === "d" && tag[1] === d) &&
        isVerified(event),
    ),
  ].sort((a, b) => b.created_at - a.created_at);
  return copies.find((event) => event.kind === ARTICLE_KIND) || copies[0];
};

/* ── Publishing ───────────────────────────────────────────────────────────── */

/**
 * Publishes a signed event and returns the URLs of the relays that accepted it.
 * publishEvent can't be used for this: it reports success as soon as the event
 * shows up locally.
 */
const publishToRelays = async (event, relays) => {
  const accepted = new Set();
  try {
    const ndkEvent = new NDKEvent(ndkInstance, event);
    const firstAccepted = new Promise((resolve) =>
      ndkEvent.on("relay:published", (relay) => {
        accepted.add(normalizeRelay(relay.url));
        resolve();
      }),
    );
    // NDK throws when no relay accepted the event.
    const settled = ndkEvent
      .publish(NDKRelaySet.fromRelayUrls(relays, ndkInstance), PUBLISH_TIMEOUT_MS)
      .then((set) => set.forEach((relay) => accepted.add(normalizeRelay(relay.url))))
      .catch((err) => console.error("[ZapGoals] publish failed", err));
    await Promise.race([
      settled,
      firstAccepted.then(
        () => new Promise((resolve) => setTimeout(resolve, PUBLISH_GRACE_MS)),
      ),
    ]);
  } catch (err) {
    console.error("[ZapGoals] publish failed", err);
  }
  return relays.filter((url) => accepted.has(url));
};

export const buildZapGoal = ({
  amount,
  description,
  closedAt,
  aTag,
  relays: goalRelays,
}) => {
  // relay.nsec.app only carries remote signer traffic.
  const relays = uniqueRelays([...relaysOnPlatform, ...goalRelays])
    .filter((url) => !url.includes("relay.nsec.app"))
    .slice(0, MAX_GOAL_RELAYS);
  return {
    kind: ZAP_GOAL_KIND,
    content: description.trim(),
    tags: [
      // Millisats as text: large targets do not fit a JS integer.
      ["amount", `${sanitizeGoalAmount(amount)}000`],
      ["relays", ...relays],
      ...(closedAt ? [["closed_at", String(closedAt)]] : []),
      ["a", aTag],
      [
        "client",
        "Yakihonne",
        "31990:20986fb83e775d96d188ca5c9df10ce6d613e0eb7e5768a0f0b12b37cdac21b3:1700732875747",
      ],
    ],
  };
};

/**
 * Signs and publishes a goal. Returns the goal tag for the article, or null when
 * no relay accepted the goal.
 */
export const publishZapGoal = async ({ userRelays, ...goal }) => {
  // Every account gets our premium relay in its list. Those relays only serve
  // members, so receipts sent there could not be counted by anyone else.
  const premiumRelays = await resolvePremiumRelays(userRelays);
  const draft = buildZapGoal({
    ...goal,
    relays: getWriteRelays(userRelays).filter(
      (url) => !premiumRelays.includes(url),
    ),
  });
  const event = await InitEvent(draft);
  if (!event) return null;
  const relays = draft.tags.find((tag) => tag[0] === "relays").slice(1);
  const acceptedBy = await publishToRelays(event, relays);
  if (acceptedBy.length === 0) return null;
  goalsCache.set(event.id, parseZapGoal(event));
  return ["goal", event.id, acceptedBy[0]];
};

/** Requests deletion of goals, skipping any the user is not the author of. */
export const deleteZapGoals = async (goalTags, pubkey, userRelays) => {
  for (const goalTag of goalTags) {
    const goal = await fetchZapGoal(goalTag);
    if (goal?.pubkey !== pubkey) continue;
    const event = await InitEvent({
      kind: 5,
      content: "",
      tags: [
        ["e", goal.id],
        ["k", String(ZAP_GOAL_KIND)],
      ],
    });
    if (!event) continue;
    // Not awaited: the article is already out, and a deletion is only a request.
    publishToRelays(
      event,
      uniqueRelays([
        ...goal.relays,
        ...relaysOnPlatform,
        ...getWriteRelays(userRelays),
      ]),
    );
  }
};
