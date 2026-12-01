import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSelector, useDispatch } from "react-redux";
import { logoutUser } from "@/Helpers/AccountInit";
import { getPlans, getSubscriptionLink } from "@/Endpoionts/payment";
import { setForcePaywall } from "@/Store/Slices/Subscription";
import { closePaymentSheet } from "@/Store/Slices/PaymentSheet";
import { setToast } from "@/Store/Slices/Extras";
import { copyText } from "@/Helpers/Helpers";
import useSubscriptionRefresh from "@/hooks/useSubscriptionRefresh";
import Spinner from "./Spinner";
import Button from "./UI/Button";
import Overlay from "./Overlay";
import QRCode from "react-qr-code";
import axios from "axios";
import useLightningPayment from "@/hooks/useLightningPayment";
import Icon from "./LucideIcon";
import { useTranslation } from "react-i18next";
import {
  PAYMENT_SHEET_Z_INDEX,
  PAYMENT_SHEET_CHILD_Z_INDEX,
} from "./Payment/paymentSheetConstants";

const COMPARE_ROWS = [
  { labelKey: "APrc035", creator: true, pro: true },
  { labelKey: "APrc036", creator: true, pro: true },
  { labelKey: "APrc037", creator: true, pro: true },
  { labelKey: "APrc015", creator: true, pro: true },
  { labelKey: "APrc016", creator: true, pro: true },
  { labelKey: "APrc038", creator: "APrc057", pro: "APrc058" },
  { labelKey: "APrc039", creator: "APrc059", pro: "APrc060" },
  { labelKey: "APrc040", creator: false, pro: true },
  { labelKey: "ALPg021", creator: "APrc061", pro: "APrc062" },
  { labelKey: "APrc041", creator: "APrc061", pro: "APrc062" },
  { labelKey: "APrc042", creator: "APrc061", pro: "APrc062" },
  { labelKey: "APrc043", creator: true, pro: true },
];

const FAQ_ITEMS = [
  {
    q: "Do I need a Nostr account?",
    a: "Yes — your keypair (npub / nsec) is your identity on YakiPro. You can generate one in-app or import an existing one. Your private key is never stored on our servers.",
  },
  {
    q: "How do Lightning payments work?",
    a: "Premium content is gated via NIP-63. Your subscribers pay you directly via Lightning invoice — we never touch the funds. You keep 100% of every sat.",
  },
  {
    q: "What is Blossom storage?",
    a: "Blossom is a Nostr-native media hosting protocol. YakiPro gives you a dedicated Blossom server for images and files used in your articles — 50 GB on Creator, 100 GB on Pro.",
  },
  {
    q: "Can I switch plans?",
    a: "Yes, upgrade or downgrade at any time. Your published content, subscriber list, and analytics history are always yours regardless of plan.",
  },
  {
    q: "Is my content portable?",
    a: "Completely. Every article is a signed Nostr event on relays you control. You can read and republish your content with any Nostr-compatible client — YakiPro is just one window.",
  },
  {
    q: "Can I pay in Bitcoin?",
    a: "Yes. Pay via Lightning. Invoices are generated instantly — no custodial wallets required.",
  },
];

function CellValue({ value, t }) {
  if (value === true)
    return <Icon name="check" size={20} v={2} isBoldThemeColor />;
  if (value === false)
    return (
      <span style={{ color: "var(--color-text-muted)", fontSize: "0.9rem" }}>
        –
      </span>
    );
  return (
    <span
      style={{
        fontSize: "0.75rem",
        fontWeight: 700,
        color: "var(--color-primary-accent)",
      }}
    >
      {t(value)}
    </span>
  );
}

function useReveal(dep, rootRef) {
  useEffect(() => {
    if (rootRef && !rootRef.current) return;
    const scope = rootRef?.current || document;
    const els = scope.querySelectorAll(".ip-reveal");
    if (els.length === 0) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        });
      },
      { root: rootRef?.current || null, threshold: 0.08 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [dep, rootRef]);
}

function LightningInvoiceOverlay({
  invoice,
  planName,
  sats,
  onClose,
  userPub,
  onPaid,
}) {
  const { status, data } = useLightningPayment(userPub);

  useEffect(() => {
    if (status === "paid") onPaid();
  }, [status]);

  const expiryDate = data?.next_subscription
    ? new Date(data.next_subscription * 1000).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    })
    : null;

  if (status === "paid") {
    return (
      <Overlay exit={onClose} width={420} zIndex={PAYMENT_SHEET_CHILD_Z_INDEX}>
        <div
          className="fx-centered fx-col box-pad-h box-pad-v"
          style={{ rowGap: "20px", textAlign: "center" }}
        >
          <div
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "50%",
              background: "var(--color-green-side)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--color-green-main)",
            }}
          >
            <Icon name="checkmark" size={32} />
          </div>
          <div className="fx-centered fx-col" style={{ rowGap: "6px" }}>
            <h3 style={{ color: "var(--color-green-main)", margin: 0 }}>
              Payment confirmed!
            </h3>
            <p
              className="p-secondary-c"
              style={{ margin: 0, fontSize: "0.85rem" }}
            >
              {planName} plan activated
              {expiryDate && (
                <>
                  {" "}
                  · renews{" "}
                  <span
                    style={{
                      color: "var(--color-primary-text)",
                      fontWeight: 600,
                    }}
                  >
                    {expiryDate}
                  </span>
                </>
              )}
            </p>
          </div>
          <p
            className="p-secondary-c"
            style={{ fontSize: "0.78rem", margin: 0 }}
          >
            Updating your account…
          </p>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay exit={onClose} width={420} zIndex={PAYMENT_SHEET_CHILD_Z_INDEX}>
      <div
        className="fx-centered fx-col box-pad-h box-pad-v"
        style={{ rowGap: "18px" }}
      >
        <div
          className="fx-centered fx-col fit-container"
          style={{ rowGap: "2px", textAlign: "center" }}
        >
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "50%",
              // --color-primary-light is #86318c08 (~3% alpha), which renders as no
              // visible fill at all. Use an explicit accent tint so the badge reads.
              background: "rgba(238,119,0,0.12)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: "4px",
            }}
          >
            <Icon name="bolt" size={22} />
          </div>
          <h3 style={{ margin: 0, fontSize: "1.75rem" }}>Pay with Lightning</h3>
          <p
            className="p-secondary-c"
            style={{ fontSize: "0.85rem", margin: 0 }}
          >
            {planName}{" "}plan &nbsp;·&nbsp;
            <span className="orange-c" style={{ fontWeight: 700 }}>
              {sats} sats
            </span>
          </p>
        </div>

        <div
          style={{
            background: "#ffffff",
            padding: "20px",
            borderRadius: "20px",
            display: "flex",
            boxShadow: "0 4px 24px rgba(247,88,22,0.12)",
          }}
        >
          <QRCode value={invoice} size={216} />
        </div>

        <div
          className="fit-container fx-scattered"
          style={{
            cursor: "pointer",
            columnGap: "12px",
            borderRadius: "14px",
            background: "var(--color-subtle-fill)",
            border: "1px solid var(--color-hairline)",
            padding: "14px 16px",
          }}
          onClick={() => copyText(invoice, "Invoice copied!")}
        >
          <p
            className="p-secondary-c"
            style={{
              fontSize: "0.78rem",
              fontFamily: "monospace",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              flex: 1,
              margin: 0,
            }}
          >
            {invoice.slice(0, 48)}…
          </p>
          <span
            className="orange-c"
            style={{ fontSize: "0.8rem", fontWeight: 600, flexShrink: 0 }}
          >
            Copy
          </span>
        </div>

        <div
          className="fx-centered fit-container"
          style={{ columnGap: "10px" }}
        >
          {/* Spinner's track is a hardcoded white rgba, which reads grey rather than the
              reference's orange ring — and it's shared app-wide, so tint locally instead. */}
          <span
            style={{
              display: "inline-block",
              width: 14,
              height: 14,
              border: "2px solid rgba(238,119,0,0.25)",
              borderTopColor: "var(--color-primary-accent)",
              borderRadius: "50%",
              animation: "login-spin 0.7s linear infinite",
              verticalAlign: "middle",
            }}
          />
          <p
            className="orange-c"
            style={{ fontSize: "0.82rem", fontWeight: 600, margin: 0 }}
          >
            Waiting for payment...
          </p>
        </div>

        {status === "error" && (
          <p
            className="p-secondary-c"
            style={{ fontSize: "0.78rem", margin: 0, textAlign: "center" }}
          >
            Connection lost. Please refresh if payment was sent.
          </p>
        )}

        <button
          onClick={onClose}
          className="fit-container fx-centered"
          style={{
            background: "transparent",
            border: "1px solid var(--color-primary-accent)",
            borderRadius: "999px",
            color: "var(--color-primary-accent)",
            fontSize: "0.9rem",
            fontWeight: 600,
            padding: "11px 0",
            cursor: "pointer",
          }}
        >
          Cancel
        </button>
      </div>
    </Overlay>
  );
}

function PricingCards({ isLn, setIsLn, userPub }) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const [plans, setPlans] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [lightningInvoice, setLightningInvoice] = useState(null);
  const [activePlan, setActivePlan] = useState(null);
  const { confirming, startPolling, refreshOnce } = useSubscriptionRefresh();

  useEffect(() => {
    getPlans().then(setPlans);
  }, []);

  const generateLightningInvoice = async (plan) => {
    const lnAddr = process.env.NEXT_PUBLIC_YAKIPRO_LIGHTNING_ADDR;
    if (!lnAddr) return null;

    const [username, domain] = lnAddr.split("@");
    const lnurlpUrl = `https://${domain}/.well-known/lnurlp/${username}`;

    const lnurlRes = await axios.get(lnurlpUrl);
    const callback = lnurlRes.data.callback;

    const msats = plan.sats_price * 1000;
    const description = JSON.stringify({ plan: plan.id, pubkey: userPub });

    const invoiceRes = await axios.get(callback, {
      params: { amount: msats, comment: description },
    });

    return invoiceRes.data.pr;
  };

  const subscriptionStatus = useSelector((state) => state.subscription?.status);
  const lnConfirmingRef = useRef(false);

  const isPaidStatus = (status) =>
    !!status?.active && !status.in_trial && !status.access_blocked;

  const closeSheet = () => {
    dispatch(closePaymentSheet());
    dispatch(setForcePaywall(false));
  };

  // A Lightning payment the status endpoint had not caught up with yet: the
  // sheet closes once polling sees it.
  useEffect(() => {
    if (!lnConfirmingRef.current || confirming) return;
    lnConfirmingRef.current = false;
    if (isPaidStatus(subscriptionStatus)) closeSheet();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirming]);

  const closeInvoice = () => {
    setLightningInvoice(null);
    setActivePlan(null);
  };

  // Not a page reload: the sheet also opens over an editor, where a reload would
  // discard what the author is writing.
  const handleLightningPaid = async () => {
    const [next] = await Promise.all([
      refreshOnce(),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
    closeInvoice();
    if (isPaidStatus(next)) {
      closeSheet();
    } else {
      lnConfirmingRef.current = true;
      startPolling();
    }
  };

  const handleCheckout = async (product) => {
    setIsLoading(true);
    try {
      if (isLn) {
        const invoice = await generateLightningInvoice(product);
        if (invoice) {
          setActivePlan(product);
          setLightningInvoice(invoice);
        } else {
          // Previously a null invoice left the button spinning back to idle with no
          // feedback, which looked identical to "the QR never showed up".
          dispatch(setToast({ type: 2, desc: t("AENEcn9") }));
        }
      } else {
        const res = await getSubscriptionLink({ plan_id: product.id });
        // Checkout opens in a NEW tab, so this tab keeps its stale pre-payment
        // state. Poll the server (beating the Stripe/Airwallex webhook) so the
        // paywall lifts on its own once the purchase confirms — no reconnect.
        if (res && res.url) startPolling();
      }
    } catch (err) {
      console.error(err);
      if (isLn) dispatch(setToast({ type: 2, desc: t("A6huCnT") }));
    }
    setIsLoading(false);
  };
  return (
    <section
      className="lp-section"
      style={{ background: "transparent", paddingTop: 0 }}
    >
      <div
        style={{
          position: "absolute",
          top: -60,
          right: -60,
          width: 440,
          height: 440,
          background:
            "radial-gradient(ellipse at center, rgba(247,88,22,0.09) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div className="lp-section-inner box-pad-v">
        {confirming && (
          <div
            className="fx-centered round-corner box-pad-h-m box-pad-v-s"
            style={{
              margin: "0 auto 20px",
              width: "fit-content",
              maxWidth: "100%",
              background: "var(--color-primary-light)",
              columnGap: "10px",
            }}
          >
            <Spinner size={16} />
            <p
              className="orange-c"
              style={{ fontSize: "0.85rem", fontWeight: 600, margin: 0 }}
            >
              Confirming your subscription…
            </p>
          </div>
        )}

        <div
          style={{
            display: "flex",
            justifyContent: "center",
          }}
        >
          <div className="lp-pricing-toggle">
            <button
              className={`lp-pricing-toggle-btn${!isLn ? " active" : ""}`}
              onClick={() => setIsLn(false)}
            >
              {t("APrc007")}
            </button>
            <button
              className={`lp-pricing-toggle-btn${isLn ? " active" : ""}`}
              onClick={() => setIsLn(true)}
            >
              {t("APrc008")}
            </button>
          </div>
        </div>

        <div
          className="lp-pricing-cards ip-reveal"
          style={{ maxWidth: 780 }}
        >
          {plans.map((plan, idx) => {
            const isHighlighted = idx === plans.length - 1;
            return (
              <div
                key={plan.id}
                className={`lp-plan-card${isHighlighted ? " lp-plan-card-pro" : ""}`}
              >
                <div>
                  <div className="lp-plan-name">{plan.name}</div>
                  <div className="lp-plan-price-row">
                    {isLn ? (
                      <>
                        <span
                          className="lp-plan-amount"
                          style={{ fontSize: "2.2rem" }}
                        >
                          {plan.sats_price?.toLocaleString()}
                        </span>
                        <span className="lp-plan-period">
                          {" "}
                          sats / {t("APrc031")}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="lp-plan-amount">${plan.usd_price}</span>
                        <span className="lp-plan-period"> / {t("APrc031")}</span>
                      </>
                    )}
                  </div>
                  <div className="lp-plan-sats">
                    {isLn ? (
                      <span>
                        ~${plan.usd_price} / {t("APrc031")}
                      </span>
                    ) : (
                      <span>
                        ~{plan.sats_price?.toLocaleString()} sats / {t("APrc031")}
                      </span>
                    )}
                  </div>
                </div>
                <div className="lp-plan-divider" />
                <ul className="lp-plan-features">
                  {(plan.perks || []).map((perk) => (
                    <li key={perk} className="lp-plan-feature">
                      <span className="lp-plan-feature-icon">
                        <Icon name="check" size={20} v={2} isBoldThemeColor />
                      </span>
                      {perk}
                    </li>
                  ))}
                </ul>
                <button
                  className={`lp-btn lp-btn-lg${isHighlighted ? " lp-btn-primary" : " lp-btn-outline"}`}
                  style={{ width: "100%", borderRadius: 8 }}
                  disabled={isLoading}
                  onClick={() => handleCheckout(plan)}
                >
                  {isLoading ? (
                    <Spinner size={14} />
                  ) : isHighlighted ? (
                    t("APrc021")
                  ) : (
                    t("APrc006")
                  )}
                </button>
              </div>
            );
          })}
        </div>

      </div>

      {lightningInvoice && activePlan && (
        <LightningInvoiceOverlay
          invoice={lightningInvoice}
          planName={activePlan.name}
          sats={activePlan.sats_price?.toLocaleString()}
          userPub={userPub}
          onPaid={handleLightningPaid}
          onClose={closeInvoice}
        />
      )}
    </section>
  );
}

function CompareTable() {
  const { t } = useTranslation();
  return (
    <section className="lp-section" style={{ background: "transparent" }}>
      <div className="lp-section-inner">
        <div
          className="ip-reveal"
          style={{ textAlign: "center", marginBottom: 40 }}
        >
          <span className="lp-section-label">{t("APrc004")}</span>
          <h2 className="lp-section-title" style={{ color: "var(--color-landing-text)" }}>
            {t("APrc033")}
          </h2>
        </div>
        <div
          className="lp-compare-table ip-reveal ip-reveal-d1"
          style={{ maxWidth: 780, margin: "0 auto" }}
        >
          <div className="lp-compare-row header">
            <div className="lp-compare-cell header-cell">{t("APrc034")}</div>
            <div className="lp-compare-cell center header-cell">
              {t("APrc009")}
            </div>
            <div
              className="lp-compare-cell center header-cell lp-compare-cell-pro"
            >
              {t("APrc019")}
            </div>
          </div>
          {COMPARE_ROWS.map((row) => (
            <div key={row.labelKey} className="lp-compare-row">
              <div className="lp-compare-cell">{t(row.labelKey)}</div>
              <div className="lp-compare-cell center">
                <CellValue value={row.creator} t={t} />
              </div>
              <div className="lp-compare-cell center">
                <CellValue value={row.pro} t={t} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function FaqSection() {
  const { t } = useTranslation()
  const [openFaq, setOpenFaq] = useState(null);
  return (
    <section className="lp-section" style={{ background: "transparent" }}>
      <div
        style={{
          position: "absolute",
          bottom: -60,
          left: -60,
          width: 400,
          height: 400,
          background:
            "radial-gradient(ellipse at center, rgba(105,123,216,0.09) 0%, transparent 70%)",
          pointerEvents: "none",
        }}
      />
      <div className="lp-section-inner">
        <div
          className="ip-reveal"
          style={{ textAlign: "center", marginBottom: 40 }}
        >
          <span className="lp-section-label">{t("APrc005")}</span>
          <h2 className="lp-section-title" style={{ color: "var(--color-landing-text)" }}>
            {t("APrc044")}
          </h2>
        </div>
        <div
          className="lp-faq ip-reveal ip-reveal-d1"
          style={{ maxWidth: 780, margin: "0 auto" }}
        >
          {FAQ_ITEMS.map((item, i) => (
            <div
              key={i}
              className="lp-faq-item"
              onClick={() => setOpenFaq(openFaq === i ? null : i)}
            >
              <div className="lp-faq-trigger">
                <p className="lp-faq-q">{item.q}</p>
                <span className={`lp-faq-icon${openFaq === i ? " open" : ""}`}>
                  +
                </span>
              </div>
              {openFaq === i && <p className="lp-faq-a">{item.a}</p>}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function UserHero({ metadata }) {
  const name = metadata?.display_name || metadata?.name || "Creator";
  const image = metadata?.picture || metadata?.image;
  const nip05 = metadata?.nip05;

  return (
    <div className="ip-hero">
      <div className="ip-hero-glow ip-hero-glow-1" />
      <div className="ip-hero-glow ip-hero-glow-2" />

      <div className="ip-hero-inner">
        <div className="ip-hero-identity">
          <div className="ip-hero-avatar-wrap">
            {image ? (
              <img src={image} alt={name} className="ip-hero-avatar" />
            ) : (
              <div className="ip-hero-avatar ip-hero-avatar-fallback">
                {name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="ip-hero-avatar-ring" />
          </div>
          <div className="ip-hero-name-block">
            <p className="ip-hero-greeting">Welcome back,</p>
            <h2 className="ip-hero-name">{name}</h2>
            {nip05 && (
              <p className="ip-hero-nip05">
                <Icon name="checkmark" size={12} /> {nip05}
              </p>
            )}
            <Button
              size="s"
              type="gray"
              onClick={logoutUser}
              style={{ width: "fit-content" }}
              label={"Change user"}
              leftIcon={"switch-arrows"}
            />
          </div>
        </div>

        <div className="ip-hero-divider" />

        <div className="ip-hero-copy">
          <h1 className="ip-hero-title">
            Publishing tools built for
            <br />
            <em>creators who own their work.</em>
          </h1>
          <p className="ip-hero-sub">
            Pick a plan that matches how you publish — from Nostr-native
            basics to AI-assisted writing, audience analytics, and Lightning
            monetization.
          </p>
        </div>
      </div>
    </div>
  );
}

function PricingOverlay({ trialEnded, onBack }) {
  const userMetadata = useSelector((state) => state.userMetadata);
  const userKeys = useSelector((state) => state.userKeys);
  const [isLn, setIsLn] = useState(false);
  const [mounted, setMounted] = useState(false);
  const scrollRef = useRef(null);

  useReveal(mounted, scrollRef);

  useEffect(() => {
    setMounted(true);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const content = (
    <div
      ref={scrollRef}
      className="ip-root"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: PAYMENT_SHEET_Z_INDEX,
        width: "100vw",
        height: "100dvh",
        overflowY: "auto",
        overflowX: "hidden",
        animation: "slideUpFull .35s cubic-bezier(.4,0,.2,1) both",
      }}
    >
      {onBack && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            left: "20px",
            zIndex: PAYMENT_SHEET_Z_INDEX + 1,
          }}
        >
          <Button
            size="m"
            type="gray"
            label="Back"
            onClick={onBack}
            leftIcon={"arrow"}
            iconTransform={"rotate(90deg)"}
          />
        </div>
      )}

      <UserHero metadata={userMetadata} />

      {trialEnded && (
        <div
          style={{ maxWidth: 860, margin: "32px auto 0", padding: "0 20px" }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: "14px",
              padding: "16px 20px",
              borderRadius: "10px",
              backgroundColor: "var(--color-orange-side)",
            }}
          >
            <div className="fx-centered fx-col">
              <h4
              >
                Your trial has ended!
              </h4>
              <p
                style={{
                  margin: "4px 0 0",
                  color: "var(--color-text-secondary)",
                  lineHeight: 1.55,
                }}
                className="p-centered"
              >
                Choose a plan below to continue using YakiHonne. Your content,
                keys, and subscriber list are safe — they'll be right here when
                you're back.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className="lp-divider-line" />
      <PricingCards isLn={isLn} setIsLn={setIsLn} userPub={userKeys?.pub} />
      <div className="lp-divider-line" />
      <CompareTable />
      <div className="lp-divider-line" />
      <FaqSection />
    </div>
  );

  if (!mounted) return null;

  return createPortal(content, document.body);
}

export default function IsPremium({ children }) {
  const dispatch = useDispatch();
  const isConnected = useSelector((state) => state.isConnected);
  const loadingConnectedUser = useSelector(
    (state) => state.loadingConnectedUser,
  );
  const subscription = useSelector((state) => state.subscription);

  const authResolved = !loadingConnectedUser;
  const needsSubCheck = authResolved && isConnected;
  const subPending = needsSubCheck && !subscription.loaded;

  const isBlocked =
    needsSubCheck &&
    subscription.loaded &&
    subscription.status?.access_blocked === true;

  const forcePaywall = subscription.forcePaywall;

  if (subPending) {
    return (
      <div
        style={{
          width: "100vw",
          height: "100dvh",
          background: "var(--color-landing-bg)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Spinner size={24} />
      </div>
    );
  }

  return (
    <>
      {children}

      {isBlocked && <PricingOverlay trialEnded={true} onBack={null} />}

      {!isBlocked && forcePaywall && (
        <PricingOverlay
          trialEnded={false}
          onBack={() => dispatch(setForcePaywall(false))}
        />
      )}
    </>
  );
}

export { PricingOverlay };
