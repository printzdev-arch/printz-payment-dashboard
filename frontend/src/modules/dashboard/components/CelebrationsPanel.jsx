import React, { useEffect, useState } from "react";
import { Cake, Award, MapPin, ChevronLeft, ChevronRight } from "lucide-react";
import dashboardService from "../api/dashboardApi";
import { fileUrl, initialsOf } from "../../sale-order/utils/format";
import "../styles/dashboard.css";

const WINDOWS = [7, 30, 60];
const ROTATE_MS = 4500;
const AVATAR_COLORS = ["#0d6245", "#2563eb", "#9333ea", "#db2777", "#d97706", "#0891b2", "#4f46e5", "#be123c"];

const colorFor = (name = "") => {
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
};

// "YYYY-MM-DD" -> "05 Dec", read as a plain calendar date (no time-zone shift)
const dayMonth = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return "";
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
};

const longDate = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d).toLocaleDateString("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }) : "";
};

const whenLabel = (daysUntil) => (daysUntil === 0 ? "Today" : daysUntil === 1 ? "Tomorrow" : `in ${daysUntil} days`);
const photoSrc = (url) => (!url ? "" : url.startsWith("data:") ? url : fileUrl(url));
const yearsLabel = (n) => `${n} ${n === 1 ? "Year" : "Years"}`;
const subline = (p) => [p.role, p.branch].filter(Boolean).join(" · ");

/**
 * Round photo over the person's initials: the initials show while the photo loads, and stay when there is no
 * photo or it fails to load.
 */
const Avatar = ({ person, size = 40 }) => {
  const [broken, setBroken] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const src = photoSrc(person.photoUrl);
  const box = { width: size, height: size };
  return (
    <span className="printz-celeb-avatar-wrap" style={box}>
      <span
        className="printz-celeb-avatar printz-celeb-initials"
        style={{ ...box, fontSize: Math.round(size * 0.38), background: colorFor(person.name) }}
        aria-hidden="true"
      >
        {initialsOf(person.name)}
      </span>
      {src && !broken && (
        <img
          className="printz-celeb-avatar printz-celeb-avatar-img"
          style={{ ...box, opacity: loaded ? 1 : 0 }}
          src={src}
          alt={person.name}
          onLoad={() => setLoaded(true)}
          onError={() => setBroken(true)}
        />
      )}
    </span>
  );
};

/** Everyone with a birthday today, one at a time, turning by itself (like the intranet card). */
const TodayCarousel = ({ people }) => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = people.length;

  useEffect(() => setIndex(0), [count]);
  useEffect(() => {
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (count < 2 || paused || reduce) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), ROTATE_MS);
    return () => clearInterval(timer);
  }, [count, paused]);

  const person = people[Math.min(index, count - 1)];
  const step = (delta) => setIndex((i) => (i + delta + count) % count);

  return (
    <div
      className="printz-celeb-today printz-celeb-today-birthday"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="printz-celeb-today-main" key={person.id}>
        <Avatar person={person} size={64} />
        <div className="printz-celeb-today-text">
          <div className="printz-celeb-name">{person.name}</div>
          {person.role && <div className="printz-celeb-meta">{person.role}</div>}
          {person.branch && (
            <div className="printz-celeb-meta">
              <MapPin size={12} /> {person.branch}
            </div>
          )}
        </div>
      </div>
      {count > 1 && (
        <div className="printz-celeb-carousel-nav">
          <button type="button" aria-label="Previous birthday" onClick={() => step(-1)}>
            <ChevronLeft size={16} />
          </button>
          <span className="printz-celeb-dots" role="tablist">
            {people.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`${p.name}, ${i + 1} of ${count}`}
                className={`printz-celeb-dot${i === index ? " active" : ""}`}
                onClick={() => setIndex(i)}
              />
            ))}
          </span>
          <button type="button" aria-label="Next birthday" onClick={() => step(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
};

const CelebrationCard = ({ kind, title, icon: Icon, todayLabel, group, windowDays, isLoading }) => {
  const isAnniversary = kind === "anniversary";
  const today = group?.today || [];
  const upcoming = group?.upcoming || [];
  const hiddenCount = Math.max(0, (group?.upcomingTotal || 0) - upcoming.length);
  const total = today.length + (group?.upcomingTotal || 0);

  return (
    <div className="printz-table-card printz-celeb-card" data-kind={kind}>
      <div className="printz-card-header">
        <h3 className="printz-card-title printz-celeb-title">
          <span className="printz-celeb-title-icon">
            <Icon size={16} />
          </span>
          {title}
        </h3>
        {!isLoading && <span className="printz-badge badge-low">{total} {total === 1 ? "person" : "people"}</span>}
      </div>

      <div className="printz-celeb-section-label">{todayLabel}</div>
      {isLoading ? (
        <div className="printz-celeb-empty">Loading…</div>
      ) : today.length === 0 ? (
        <div className="printz-celeb-empty">{isAnniversary ? "No job anniversaries today" : "No birthdays today"}</div>
      ) : isAnniversary ? (
        <ul className="printz-celeb-list printz-celeb-list-today">
          {today.map((p) => (
            <li key={p.id} className="printz-celeb-row">
              <Avatar person={p} size={44} />
              <div className="printz-celeb-row-text">
                <div className="printz-celeb-name">{p.name}</div>
                <div className="printz-celeb-meta">{subline(p)}</div>
              </div>
              <span className="printz-celeb-years">{yearsLabel(p.years)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <TodayCarousel people={today} />
      )}

      <div className="printz-celeb-section-label printz-celeb-section-label-muted">
        Upcoming · next {windowDays} days
      </div>
      {isLoading ? null : upcoming.length === 0 ? (
        <div className="printz-celeb-empty">{isAnniversary ? "No upcoming job anniversaries" : "No upcoming birthdays"}</div>
      ) : (
        <>
          <ul className="printz-celeb-list printz-celeb-list-upcoming">
            {upcoming.map((p) => (
              <li key={`${p.id}-${p.date}`} className="printz-celeb-row">
                <Avatar person={p} size={36} />
                <div className="printz-celeb-row-text">
                  <div className="printz-celeb-name printz-celeb-name-sm">{p.name}</div>
                  <div className="printz-celeb-meta">{subline(p)}</div>
                </div>
                {isAnniversary && <span className="printz-celeb-years printz-celeb-years-sm">{yearsLabel(p.years)}</span>}
                <div className="printz-celeb-when">
                  <strong>{dayMonth(p.date)}</strong>
                  <span>{whenLabel(p.daysUntil)}</span>
                </div>
              </li>
            ))}
          </ul>
          {hiddenCount > 0 && <div className="printz-celeb-more">+ {hiddenCount} more in this period</div>}
        </>
      )}
    </div>
  );
};

/**
 * Employee birthdays and job anniversaries for the Admin dashboard: who has one today, and who is coming up.
 * `branchId` follows the branch picked on the dashboard ("ALL" or empty = every branch).
 */
const CelebrationsPanel = ({ branchId = "ALL" }) => {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const branchParam = branchId && String(branchId).toUpperCase() !== "ALL" ? branchId : undefined;

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);
    dashboardService
      .getAdminCelebrations({ branchId: branchParam, days })
      .then((res) => active && setData(res))
      .catch((err) => active && setError(err?.response?.data?.message || err.message || "Could not load birthdays and anniversaries"))
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, [branchParam, days]);

  const todayText = data?.today ? longDate(data.today) : "";

  return (
    <section className="printz-celeb-panel" aria-label="Birthdays and job anniversaries">
      <div className="printz-celeb-panel-head">
        <div>
          <h2 className="printz-celeb-panel-title">Birthdays &amp; Job Anniversaries</h2>
          {todayText && <p className="printz-celeb-panel-sub">{todayText}</p>}
        </div>
        <div className="printz-celeb-window" role="group" aria-label="Look ahead">
          {WINDOWS.map((w) => (
            <button key={w} type="button" className={w === days ? "active" : ""} aria-pressed={w === days} onClick={() => setDays(w)}>
              Next {w} days
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="printz-celeb-error" role="alert">
          {error}
        </div>
      ) : (
        <div className="printz-celeb-grid">
          <CelebrationCard
            kind="birthday"
            title="Birthdays"
            icon={Cake}
            todayLabel="Birthday Today"
            group={data?.birthdays}
            windowDays={days}
            isLoading={isLoading && !data}
          />
          <CelebrationCard
            kind="anniversary"
            title="Job Anniversaries"
            icon={Award}
            todayLabel="Job Anniversary Today"
            group={data?.anniversaries}
            windowDays={days}
            isLoading={isLoading && !data}
          />
        </div>
      )}
    </section>
  );
};

export default CelebrationsPanel;
