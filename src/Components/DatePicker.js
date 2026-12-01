import React, { useMemo, useState } from "react";
import { useDispatch } from "react-redux";
import { useTranslation } from "react-i18next";
import { setToast } from "@/Store/Slices/Extras";
import Overlay from "./Overlay";
import Select from "./UI/Select";
import Button from "./UI/Button";

const currentYear = new Date().getFullYear();

const getMonths = (language) => {
  const format = new Intl.DateTimeFormat(language, { month: "long" });
  return Array.from({ length: 12 }, (_, i) => ({
    display_name: format.format(new Date(2000, i, 1)),
    value: i + 1,
  }));
};

const years = Array.from({ length: 3 }, (_, i) => ({
  display_name: String(currentYear + i),
  value: currentYear + i,
}));

const getDaysForMonth = (month, year) => {
  const daysInMonth = new Date(year, month, 0).getDate();
  return Array.from({ length: daysInMonth }, (_, i) => ({
    display_name: String(i + 1),
    value: i + 1,
  }));
};

const hours = Array.from({ length: 12 }, (_, i) => ({
  display_name: String(i + 1),
  value: i + 1,
}));

const minutes = Array.from({ length: 61 }, (_, i) => ({
  display_name: String(i),
  value: i,
}));

const dayTime = [
  { display_name: "AM", value: "am" },
  { display_name: "PM", value: "pm" },
];

export default function DatePicker({
  close,
  onSelect,
  selected,
  remove = true,
}) {
  const dispatch = useDispatch();
  const { t, i18n } = useTranslation();
  const months = getMonths(i18n.resolvedLanguage || i18n.language);
  const now = selected ? new Date(selected * 1000) : new Date();

  const currentHour24 = now.getHours();
  const currentHour12 = currentHour24 % 12 || 12;
  const currentPeriod = currentHour24 >= 12 ? "pm" : "am";

  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState(now.getDate());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedHour, setSelectedHour] = useState(currentHour12);
  const [selectedMinute, setSelectedMinute] = useState(now.getMinutes());
  const [selectedDayPeriod, setSelectedDayPeriod] = useState(currentPeriod);

  const days = useMemo(
    () => getDaysForMonth(selectedMonth, selectedYear),
    [selectedMonth, selectedYear],
  );

  const convertTo24h = (hour, period) => {
    if (period === "pm" && hour !== 12) return hour + 12;
    if (period === "am" && hour === 12) return 0;
    return hour;
  };

  const getUnixTimestamp = ({ year, month, day, hour, minute, period }) => {
    const hour24 = convertTo24h(hour, period);
    return Math.floor(
      new Date(year, month - 1, day, hour24, minute, 0, 0).getTime() / 1000,
    );
  };

  const handleOnSelect = () => {
    const timestamp = getUnixTimestamp({
      year: selectedYear,
      month: selectedMonth,
      day: selectedDay,
      hour: selectedHour,
      minute: selectedMinute,
      period: selectedDayPeriod,
    });
    const now = Math.floor(Date.now() / 1000);
    if (timestamp <= now) {
      dispatch(setToast({ type: 2, desc: t("AZgl011") }));
    } else {
      onSelect(timestamp);
    }
  };

  return (
    <Overlay exit={close} width={500} id="date-picker" allowOverFlow={true}>
      <div
        className="box-pad-h box-pad-v fx-centered fx-col fx-start-h fx-start-v"
        style={{ overflow: "visible", gap: "1rem" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fit-container fx-centered">
          <h4>{t("AZgl021")}</h4>
        </div>

        <p className="gray-c">{t("AZgl022")}</p>
        <div className="fit-container fx-scattered" style={{ gap: "8px" }}>
          <Select
            options={days}
            value={selectedDay}
            onChange={setSelectedDay}
            full={true}
            label={t("AZgl023")}
          />
          <Select
            options={months}
            value={selectedMonth}
            onChange={setSelectedMonth}
            full={true}
            label={t("AZgl024")}
          />
          <Select
            options={years}
            value={selectedYear}
            onChange={setSelectedYear}
            full={true}
            label={t("AZgl025")}
          />
        </div>

        <p className="gray-c">{t("AZgl026")}</p>
        <div className="fit-container fx-scattered" style={{ gap: "8px" }}>
          <Select
            options={hours}
            value={selectedHour}
            onChange={setSelectedHour}
            full={true}
            label={t("AZgl027")}
          />
          <Select
            options={minutes}
            value={selectedMinute}
            onChange={setSelectedMinute}
            full={true}
            label={t("AZgl028")}
          />
          <Select
            options={dayTime}
            value={selectedDayPeriod}
            onChange={setSelectedDayPeriod}
            full={true}
            label={t("AZgl029")}
          />
        </div>

        <div className="fit-container fx-gap-h fx-scattered">
          {selected && remove && (
            <Button
              label={t("AzkTxuy")}
              type="red"
              full={true}
              onClick={() => onSelect(undefined)}
            />
          )}
          <Button
            label={t("AZgl030")}
            type="primary"
            full={true}
            onClick={handleOnSelect}
          />
        </div>
      </div>
    </Overlay>
  );
}
