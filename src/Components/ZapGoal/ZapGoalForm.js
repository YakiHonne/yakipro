import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import DatePicker from "@/Components/DatePicker";
import Icon from "@/Components/LucideIcon";
import Button from "@/Components/UI/Button";
import useAccessFailure from "@/hooks/useAccessFailure";
import {
  FREE_ZAP_GOAL_LIMIT,
  MAX_GOAL_DESCRIPTION,
  isAboveFreeLimit,
  sanitizeGoalAmount,
} from "@/Helpers/ZapGoals";

export const GOAL_ERRORS = {
  amount: "AZgl009",
  limit: "AZgl008",
  description: "AZgl010",
  closedAt: "AZgl011",
  noAddress: "AZgl012",
  noZaps: "AZgl013",
};

export const GOAL_LIMIT_PARAMS = {
  max: FREE_ZAP_GOAL_LIMIT.toLocaleString("en"),
};

export default function ZapGoalForm({
  value,
  onChange,
  isLimited,
  walletError,
  disabled,
}) {
  const { t, i18n } = useTranslation();
  const { showPaymentSheet } = useAccessFailure();
  const [showDatePicker, setShowDatePicker] = useState(false);
  const update = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="zap-goal-form">
      {showDatePicker && (
        <DatePicker
          close={() => setShowDatePicker(false)}
          selected={value.closedAt}
          remove={false}
          onSelect={(closedAt) => {
            update({ closedAt });
            setShowDatePicker(false);
          }}
        />
      )}
      {walletError && <p className="p-red-c">{t(GOAL_ERRORS[walletError])}</p>}
      <div className="zap-goal-amount">
        <input
          type="text"
          inputMode="numeric"
          className="if fit-container"
          aria-label={t("AZgl004")}
          placeholder={t("AZgl004")}
          value={value.amount ? Number(value.amount).toLocaleString("en") : ""}
          onChange={(e) => update({ amount: sanitizeGoalAmount(e.target.value) })}
          disabled={disabled}
        />
        <span className="p-secondary-c">{t("AZgl020")}</span>
      </div>
      {isAboveFreeLimit(value.amount, isLimited) && (
        <div className="zap-goal-box">
          <p>{t("AZgl008", GOAL_LIMIT_PARAMS)}</p>
          <Button
            label={t("APrc021")}
            onClick={() => showPaymentSheet("zap-goal")}
          />
        </div>
      )}
      <input
        type="text"
        className="if fit-container"
        aria-label={t("AZgl005")}
        placeholder={t("AZgl005")}
        value={value.description}
        maxLength={MAX_GOAL_DESCRIPTION}
        onChange={(e) => update({ description: e.target.value })}
        disabled={disabled}
      />
      <div className="fit-container fx-scattered fx-wrap" style={{ gap: "12px" }}>
        <div
          className="fx-centered pointer"
          onClick={() => !disabled && setShowDatePicker(true)}
        >
          <Icon name="calendar" size={20} />
          <p>
            {value.closedAt
              ? t("AZgl007", {
                  date: new Date(value.closedAt * 1000).toLocaleString(
                    i18n.resolvedLanguage || i18n.language,
                    { dateStyle: "medium", timeStyle: "short" },
                  ),
                  interpolation: { escapeValue: false },
                })
              : t("AZgl006")}
          </p>
        </div>
        {value.closedAt && (
          <Button
            label={t("AzkTxuy")}
            type="gst"
            onClick={() => update({ closedAt: null })}
            disabled={disabled}
          />
        )}
      </div>
      <p className="p-secondary-c">{t("AZgl015")}</p>
    </div>
  );
}
