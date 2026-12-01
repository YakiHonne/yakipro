import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useTranslation } from "react-i18next";
import { setToast } from "@/Store/Slices/Extras";
import { nanoid } from "nanoid";
import { extractNip19 } from "@/Helpers/NoteHelpers";
import { FileUpload } from "@/Helpers/FileUpload";
import Overlay from "@/Components/Overlay";
import Spinner from "@/Components/Spinner";
import Icon from "@/Components/LucideIcon";
import Toggle from "@/Components/Toggle";
import Button from "@/Components/UI/Button";
import { InitEvent } from "@/Helpers/Encryptions";
import { publishEvent } from "@/Helpers/Helpers";
import usePlans from "@/hooks/usePlans";
import PublishResultOverlay from "@/Components/PublishResultOverlay";
import PremiumRequirementsOverlay, {
  isPremiumWarningDismissed,
} from "@/Components/PremiumRequirementsOverlay";
import { resolvePremiumRelays } from "@/Helpers/PremiumRelays";
import useAccountAccess from "@/hooks/useAccountAccess";
import ZapGoalForm, {
  GOAL_ERRORS,
  GOAL_LIMIT_PARAMS,
} from "@/Components/ZapGoal/ZapGoalForm";
import {
  EMPTY_GOAL,
  deleteZapGoals,
  fetchLatestCopy,
  fetchZapGoal,
  getGoalError,
  getGoalTag,
  getGoalWalletError,
  getWriteRelays,
  publishZapGoal,
} from "@/Helpers/ZapGoals";

const CLIENT_TAG = [
  "client",
  "Yakihonne",
  "31990:20986fb83e775d96d188ca5c9df10ce6d613e0eb7e5768a0f0b12b37cdac21b3:1700732875747",
];

function wordCount(str) {
  return str.trim() ? str.trim().split(/\s+/).length : 0;
}
function readTime(str) {
  return Math.max(1, Math.round(wordCount(str) / 200));
}

const getTagList = (event) =>
  (event?.tags || [])
    .filter((tag) => tag[0] === "t" && tag[1])
    .map((tag) => tag[1])
    .join(", ");

const isPremiumEvent = (event) =>
  (event?.tags || []).some((tag) => tag[0] === "nip63");

const ImgIcon = () => (
  <svg
    width="48"
    height="48"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ color: "var(--color-text-muted)" }}
  >
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <polyline points="21 15 16 10 5 21" />
  </svg>
);

export default function ArticlePublishModalV2({
  exit,
  initialTitle = "",
  initialSummary = "",
  initialCoverUrl = "",
  postContent,
  imetas = [],
  editId = "",
  editEvent = null,
  sessionRef,
}) {
  const dispatch = useDispatch();
  const { t } = useTranslation();
  const userKeys = useSelector((state) => state.userKeys);
  const userRelays = useSelector((state) => state.userRelays);
  const userMetadata = useSelector((state) => state.userMetadata);

  const [title, setTitle] = useState(initialTitle);
  const [summary, setSummary] = useState(initialSummary);
  const [coverUrl, setCoverUrl] = useState(initialCoverUrl);
  const [tagsInput, setTagsInput] = useState(() => getTagList(editEvent));
  const [isLoading, setIsLoading] = useState(false);
  const [isCoverUploading, setIsCoverUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isPremium, setIsPremium] = useState(() => isPremiumEvent(editEvent));
  const [publishedEvent, setPublishedEvent] = useState(null);
  const [premiumGate, setPremiumGate] = useState(null);
  const coverInputRef = useRef(null);
  const { plans } = usePlans();
  const hasMonetization = !!(plans?.isFiatEnable || plans?.isLnEnabled);

  const { isFree, loaded } = useAccountAccess();
  // Trials count as paid, and nobody is limited before the plan is known.
  const isLimited = loaded && isFree;
  // Only an article of this account can carry its goal over.
  const editedPost =
    editEvent && editEvent.pubkey === userKeys?.pub ? editEvent : null;
  const [goalTag, setGoalTag] = useState(() => getGoalTag(editedPost));
  // Survives a failed publish and the modal being closed, so a retry targets the
  // same article and reuses the goal that already went out.
  const [session] = useState(
    () => (sessionRef.current ??= { dTag: editId || nanoid(), goals: [] }),
  );
  const pendingGoal = session.goals.at(-1)?.value;
  // "keep" the article's goal, publish a "new" one, or "none".
  const [goalMode, setGoalMode] = useState(
    pendingGoal ? "new" : goalTag ? "keep" : "none",
  );
  const [isGoalReady, setIsGoalReady] = useState(!editedPost);
  const [currentGoal, setCurrentGoal] = useState(null);
  const [goal, setGoal] = useState(pendingGoal || EMPTY_GOAL);
  const [walletError, setWalletError] = useState("");
  const premiumTouchedRef = useRef(false);
  // The newest copy read so far, so a later read that gets no answer does not
  // fall back to the older one the editor was opened with.
  const latestCopyRef = useRef(editedPost);

  // The loaded copy can be stale, so the row shows the goal of the newest one.
  useEffect(() => {
    if (!editedPost) return;
    let cancelled = false;
    fetchLatestCopy(editedPost)
      .then((copy) => {
        if (cancelled) return;
        latestCopyRef.current = copy;
        const tag = getGoalTag(copy);
        setGoalTag(tag);
        if (!pendingGoal) setGoalMode(tag ? "keep" : "none");
        // Made premium since this copy was saved: never republish it publicly
        // unless the author switches it off here.
        if (isPremiumEvent(copy) && !premiumTouchedRef.current)
          setIsPremium(true);
      })
      .catch((err) => console.error("[zap goal] newest copy not read", err))
      .finally(() => !cancelled && setIsGoalReady(true));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    setCurrentGoal(null);
    fetchZapGoal(goalTag)
      .then((data) => !cancelled && setCurrentGoal(data))
      .catch((err) => console.error("[zap goal] goal not read", err));
    return () => {
      cancelled = true;
    };
  }, [goalTag]);

  useEffect(() => {
    if (goalMode !== "new") return;
    let cancelled = false;
    getGoalWalletError(userMetadata, userKeys?.pub)
      .then((error) => !cancelled && setWalletError(error))
      .catch((err) => console.error("[zap goal] wallet not checked", err));
    return () => {
      cancelled = true;
    };
  }, [goalMode, userMetadata, userKeys?.pub]);

  const words = wordCount(postContent);
  const mins = readTime(postContent);

  const uploadCover = async (file) => {
    if (!file?.type.startsWith("image/")) return;
    setIsCoverUploading(true);
    const result = await FileUpload({ file, userKeys, includeImeta: false });
    setIsCoverUploading(false);
    if (result?.url) setCoverUrl(result.url);
    else dispatch(setToast({ type: 2, desc: t("AApm001") }));
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadCover(file);
  };

  // Warns when the author opts into premium, while the setup can still be fixed.
  // The toggle always flips — publishing enforces the hard requirement separately.
  const handlePremiumToggle = async (next) => {
    premiumTouchedRef.current = true;
    setIsPremium(next);
    if (!next || isPremiumWarningDismissed()) return;

    const premiumRelays = await resolvePremiumRelays(userRelays);
    const hasPremiumRelays = premiumRelays.length > 0;
    if (!hasPremiumRelays || !hasMonetization) {
      setPremiumGate({ hasPremiumRelays, hasMonetization });
    }
  };

  const showGoalError = (error) =>
    dispatch(
      setToast({ type: 2, desc: t(GOAL_ERRORS[error], GOAL_LIMIT_PARAMS) }),
    );

  // The tag the published event should carry. Returns false when a new goal
  // could not be published, in which case the article must not go out either.
  const resolveGoalTag = async (withNewGoal, kind) => {
    if (withNewGoal) {
      const key = JSON.stringify(goal);
      const published = session.goals.find((g) => g.key === key);
      if (published) return published.tag;
      const tag = await publishZapGoal({
        ...goal,
        aTag: `30023:${userKeys.pub}:${session.dTag}`,
        userRelays,
      });
      if (!tag) return false;
      session.goals.push({ key, tag, value: goal });
      return tag;
    }

    const latestTag = getGoalTag(latestCopyRef.current);
    // Removal takes effect on publish only, and only for the goal the author saw.
    const isRemoved =
      kind === 30023 && goalMode === "none" && latestTag?.[1] === goalTag?.[1];
    return isRemoved ? null : latestTag;
  };

  // Goals the published article no longer points at: the one removed or replaced
  // here, and any published for an attempt that failed before its values changed.
  const deleteUnusedGoals = async (usedTag) => {
    const unused = [goalTag, ...session.goals.map((g) => g.tag)]
      .filter((tag) => tag && tag[1] !== usedTag?.[1]);
    // A goal dropped elsewhere in the meantime is not this publish's to delete.
    if (goalMode === "keep" && unused[0] === goalTag) unused.shift();
    try {
      await deleteZapGoals(unused, userKeys.pub, userRelays);
    } catch (err) {
      console.error("[zap goal] deletion not requested", err);
    }
  };

  const publish = async (kind = 30023) => {
    if (!title?.trim()) {
      dispatch(setToast({ type: 2, desc: t("AApm002") }));
      return;
    }
    if (!postContent?.trim()) {
      dispatch(setToast({ type: 2, desc: t("AApm003") }));
      return;
    }
    // Drafts never create a goal, they only carry one that already exists.
    const withNewGoal = kind === 30023 && goalMode === "new";
    if (withNewGoal) {
      const goalError = getGoalError(goal, isLimited);
      if (goalError) {
        showGoalError(goalError);
        return;
      }
    }
    // Loading starts before the relay check so the button reacts on click; the
    // NIP-11 lookups can take a few seconds when a relay is slow.
    setIsLoading(true);

    if (editedPost)
      latestCopyRef.current = await fetchLatestCopy(
        latestCopyRef.current,
      ).catch(() => latestCopyRef.current);

    // Same rule as on open, for an article made premium while this was open.
    const asPremium =
      isPremium ||
      (!premiumTouchedRef.current && isPremiumEvent(latestCopyRef.current));
    setIsPremium(asPremium);

    const premiumRelays = asPremium ? await resolvePremiumRelays(userRelays) : [];

    // The prerequisites warning fires on the toggle, not here. This remains a hard
    // stop though: an empty relay list would fall back to the default pool and
    // leak paywalled content.
    if (asPremium && premiumRelays.length === 0) {
      dispatch(setToast({ type: 2, desc: t("AsXohpb") }));
      setIsLoading(false);
      return;
    }

    if (withNewGoal) {
      const error = await getGoalWalletError(userMetadata, userKeys.pub).catch(
        () => "",
      );
      setWalletError(error);
      if (error) {
        showGoalError(error);
        setIsLoading(false);
        return;
      }
    }

    // Last step before the article: everything that can stop it is checked above.
    const publishedGoalTag = await resolveGoalTag(withNewGoal, kind);
    if (publishedGoalTag === false) {
      dispatch(setToast({ type: 2, desc: t("AZgl014") }));
      setIsLoading(false);
      return;
    }

    const created_at = Math.floor(Date.now() / 1000);
    const dTag = session.dTag;
    // When the article was first published. A draft has not been, unless it
    // belongs to an article that already is.
    const publishedCopy = [latestCopyRef.current, editedPost].find(
      (event) => event?.kind === 30023,
    );
    const publishedAt =
      publishedCopy?.tags.find((tag) => tag[0] === "published_at")?.[1] ||
      publishedCopy?.created_at ||
      created_at;

    const userTags = tagsInput
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .map((t) => ["t", t]);

    const processedContent = extractNip19(postContent);
    const imageRegex =
      /(?<!\!\[image\]\()https?:\/\/\S+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)(?!\))/g;
    const eventContent = processedContent.content.replace(
      imageRegex,
      "![image]($&)",
    );

    const cloneTag = (t) => (Array.isArray(t) ? t.map(String) : t);

    const tags = [
      CLIENT_TAG.slice(),
      ["published_at", String(publishedAt)],
      ["d", dTag],
      ["image", coverUrl],
      ["title", title],
      ["summary", summary],
      ...(asPremium ? [["-"], ["nip63"]] : []),
      ...(publishedGoalTag ? [cloneTag(publishedGoalTag)] : []),
      ...userTags,
      ...processedContent.tags.filter((t) => t[0] !== "t").map(cloneTag),
      ...imetas.map(cloneTag),
    ];

    const eventInitEx = await InitEvent({ kind, content: eventContent, tags });
    if (!eventInitEx) {
      setIsLoading(false);
      return;
    }

    // Same as notes: a normal article goes to the author's own write relays
    // rather than letting NDK's outbox model pick, so the content page can find
    // it again. Premium stays restricted to the NIP-63 relays.
    const relaysToPublish = asPremium
      ? premiumRelays
      : getWriteRelays(userRelays);
    // exclusive for premium: these relays or the publish fails, never the public
    // pool.
    const success = await publishEvent(eventInitEx, relaysToPublish, asPremium);

    // Without a relay list publishEvent reports success before any relay answered,
    // which is not enough to ask for a deletion.
    if (success && kind === 30023 && relaysToPublish.length > 0)
      await deleteUnusedGoals(publishedGoalTag);

    setIsLoading(false);

    if (!success) {
      dispatch(setToast({ type: 2, desc: t("APubFail") }));
      return;
    }

    // The next publish from this editor is a new attempt.
    sessionRef.current = null;

    // A draft has nothing to show off and no public address to link to, so it
    // keeps the plain toast; only a real publish gets the preview overlay.
    if (kind === 30024) {
      dispatch(setToast({ type: 1, desc: t("AApm004") }));
      exit();
      return;
    }

    // The next publish gets a new d tag, so leaving the composed fields in
    // place would stage a second, separate article on the next open rather than
    // an edit of this one.
    setIsPremium(false);
    setPublishedEvent(eventInitEx);
  };

  const parsedTags = tagsInput
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (publishedEvent) {
    return (
      <PublishResultOverlay
        event={publishedEvent}
        kind="article"
        article={{
          title,
          summary,
          image: coverUrl,
          isPremium,
          readTime: mins,
        }}
        exit={() => {
          setPublishedEvent(null);
          exit();
        }}
      />
    );
  }

  return (
    <>
    {premiumGate && (
      <PremiumRequirementsOverlay
        hasPremiumRelays={premiumGate.hasPremiumRelays}
        hasMonetization={premiumGate.hasMonetization}
        exit={() => setPremiumGate(null)}
      />
    )}
    <Overlay exit={exit} width={600}>
      <div className="fx-centered fx-col fit-container fx-gap-v-l">
        <div className="fit-container box-pad-h-m box-pad-v-m ">
          <h2 style={{ margin: 0 }}>{t("AGoog21")}</h2>
          <p>
            <span className="p-primary-c">{words.toLocaleString()}</span>{" "}
            <span className="p-secondary-c">{t("AApm005")}</span>
            {" ~ "}
            <span className="p-primary-c">{mins}</span>{" "}
            <span className="p-secondary-c">{t("AApm006")}</span>
          </p>
        </div>

        <div className="fit-container fx-col box-pad-h-m">
          <input
            type="text"
            className="if ifs-full "
            placeholder={t("AApm007")}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{
              border: "none",
              fontSize: "2rem",
              fontWeight: 600,
              borderRadius: 0,
              paddingLeft: 0,
            }}
            autoFocus
          />
        </div>

        <div
          className="fit-container fx-col box-pad-h-m"
          style={{ gap: "8px" }}
        >
          <p className="p-secondary-c">{t("AApm008")}</p>

          {coverUrl ? (
            <div style={{ position: "relative" }}>
              <div
                style={{
                  height: "180px",
                  backgroundImage: `url(${coverUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                  borderRadius: "10px",
                  border: "1px solid var(--color-surface-border)",
                }}
              />
              <button
                onClick={() => setCoverUrl("")}
                style={{
                  position: "absolute",
                  top: "8px",
                  right: "8px",
                  width: "28px",
                  height: "28px",
                  borderRadius: "50%",
                  border: "none",
                  background: "rgba(0,0,0,0.55)",
                  color: "#fff",
                  fontSize: "1rem",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  lineHeight: 1,
                }}
              >
                ×
              </button>
            </div>
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => coverInputRef.current?.click()}
              style={{
                border: `2px dashed ${isDragging ? "var(--color-primary-accent)" : "var(--color-surface-border)"}`,
                borderRadius: "10px",
                padding: "2.5rem 1rem",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",

                cursor: "pointer",
                transition: "border-color 0.15s",
                backgroundColor: isDragging
                  ? "var(--color-primary-light)"
                  : "transparent",
              }}
            >
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadCover(f);
                }}
              />
              {isCoverUploading ? (
                <Spinner size={32} />
              ) : (
                <>
                  <ImgIcon />
                  <p style={{ margin: 0 }}>{t("AApm009")}</p>
                  <p className="p-secondary-c" style={{ margin: 0 }}>
                    {t("AApm010")}
                  </p>
                  <Button
                    label={t("AApm011")}
                    size="s"
                    style={{ marginTop: "4px" }}
                    onClick={(e) => {
                      e.stopPropagation();
                      coverInputRef.current?.click();
                    }}
                  />
                </>
              )}
            </div>
          )}
        </div>

        <div
          className="fit-container fx-col box-pad-h-m"
          style={{ gap: "6px" }}
        >
          <p className="p-secondary-c">{t("AApm012")}</p>
          <textarea
            placeholder={t("AApm013")}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            style={{
              width: "100%",
              resize: "vertical",

              border: "none",
              borderLeft: "3px solid var(--color-primary-accent)",
              borderRadius: 0,
              background: "transparent",
              paddingLeft: "12px",
              paddingTop: "4px",
              paddingBottom: "4px",
              outline: "none",
              fontSize: "0.95rem",
              lineHeight: 1.6,
              color: "var(--color-text)",
              fontFamily: "inherit",
            }}
          />
        </div>

        <div
          className="fit-container fx-col box-pad-h-m "
          style={{ gap: "8px" }}
        >
          <p className="p-secondary-c">{t("AApm014")}</p>
          <input
            type="text"
            className="if ifs-full"
            placeholder={t("AApm015")}
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
          />
          {parsedTags.length > 0 && (
            <div
              className="fx-centered fx-start-h fx-wrap"
              style={{ gap: "6px" }}
            >
              {parsedTags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: "4px 12px",
                    borderRadius: "20px",
                    fontSize: "0.8rem",
                    fontWeight: 500,
                    backgroundColor: "var(--color-primary-light)",
                    color: "var(--color-primary-accent)",
                    border: "1px solid var(--color-primary-accent)",
                  }}
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="zap-goal-section box-pad-h-m">
          <div className="zap-goal-row">
            <div className="fx-col">
              <p>{t(goalTag ? "AZgl001" : "AZgl002")}</p>
              {!goalTag && <p className="p-secondary-c">{t("AZgl003")}</p>}
            </div>
            <Toggle
              status={goalMode !== "none"}
              setStatus={(next) =>
                setGoalMode(!next ? "none" : goalTag ? "keep" : "new")
              }
              disabled={isLoading || !isGoalReady}
            />
          </div>
          {goalTag && (
            <div className="zap-goal-box">
              <div
                className={`zap-goal-text ${goalMode === "keep" ? "" : "zap-goal-off"}`}
              >
                <p dir="auto">{currentGoal?.description || t("AZgl001")}</p>
                {currentGoal && (
                  <p className="p-secondary-c">
                    {currentGoal.target.toLocaleString("en")} {t("AZgl020")}
                  </p>
                )}
              </div>
              {goalMode !== "none" && (
                <Button
                  label={t(goalMode === "keep" ? "AZgl017" : "AZgl016")}
                  type="gray"
                  onClick={() =>
                    setGoalMode(goalMode === "keep" ? "new" : "keep")
                  }
                  disabled={isLoading || !isGoalReady}
                />
              )}
            </div>
          )}
          {goalTag && goalMode === "none" && (
            <p className="p-red-c">{t("AZgl018")}</p>
          )}
          {goalTag && goalMode === "new" && <p>{t("AZgl019")}</p>}
          {goalMode === "new" && (
            <ZapGoalForm
              value={goal}
              onChange={setGoal}
              isLimited={isLimited}
              walletError={walletError}
              disabled={isLoading}
            />
          )}
        </div>

        <div
          className="fit-container fx-scattered box-pad-h-m box-pad-v-m "
          style={{
            borderTop: "1px solid var(--color-divider)",
            paddingTop: "12px",
          }}
        >
          <div className="fx-centered fx-gap-h border-all round-corner box-pad-h-s box-pad-v-xs">
            <Icon name={"crown"} />
            <p>{t("AApm016")}</p>
            <Toggle
              small
              status={isPremium}
              setStatus={handlePremiumToggle}
            />
          </div>
          <div className="fx-centered fx-gap-h">
            <Button
              label={t("AApm017")}
              type="gst"
              onClick={() => publish(30024)}
              disabled={isLoading}
            />
            <Button
              label={t(isLoading ? "AApm018" : "AApm019")}
              onClick={() => publish(30023)}
              disabled={isLoading}
              loading={isLoading}
            />
          </div>
        </div>
      </div>
    </Overlay>
    </>
  );
}
