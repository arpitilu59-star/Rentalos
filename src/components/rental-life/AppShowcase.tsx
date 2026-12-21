import { useState, useRef, useEffect } from "react";
const roles = {
  tenant: {
    name: "RentalOS",
    desc: "Find a room, check what you owe and follow repairs from your phone.",
    archive: "tenant-app",
    screens: [
      [
        "Explore",
        "Explore Jaipur",
        "photo",
        "Mansarovar",
        "₹8,500 / month",
        "Private room · Furnished",
        "Jaipur · 1 bed",
      ],
      [
        "Bills",
        "This month",
        "",
        "Amount due",
        "₹5,925",
        "Rent per bed|₹5,500",
        "Maintenance|₹300",
        "Electricity|₹125",
        "Due date|5 Jan",
      ],
      [
        "Repairs",
        "My requests",
        "",
        "Room 204",
        "Tap leaking",
        "Kitchen tap|In progress",
        "Reported|18 Dec",
        "Plumber visit|20 Dec",
        "Door latch|Resolved",
      ],
    ],
  },
  partner: {
    name: "RentalOS Partner",
    desc: "Review booking requests, check meter readings and manage rent across your properties.",
    archive: "owner-dashboard",
    screens: [
      [
        "Overview",
        "Good morning",
        "",
        "Rent collected",
        "₹42,500",
        "Occupied beds|8 of 10",
        "Requests|3 new",
        "Bills to check|2",
        "Repairs|1 open",
      ],
      [
        "Meter",
        "Room 204",
        "",
        "Reading needs review",
        "1,180 kWh",
        "Previous|1,245 kWh",
        "Status|Lower reading",
        "Check the photo before billing.",
      ],
      [
        "Bills",
        "Electricity bill",
        "",
        "Per tenant",
        "₹125",
        "Units used|25 kWh",
        "Rate|₹10 / unit",
        "Room total|₹250",
        "Occupied beds|2",
      ],
    ],
  },
};

export function AppShowcase() {
  const [role, changeRole] = useState<keyof typeof roles>("tenant");
  const [index, select] = useState(0),
    [intro, start] = useState(0);
  const device = useRef<HTMLDivElement>(null);
  const app = roles[role];
  const [, heading, photo, info, value, ...rows] = app.screens[index];
  const setRole = (r: keyof typeof roles) => {
    if (r === role) return;
    changeRole(r);
    select(0);
    start(0);
    if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
    const sign = r === "tenant" ? 1 : -1;
    device.current?.animate(
      [
        { transform: "rotateY(" + -10 * sign + "deg)" },
        { transform: "rotateY(" + 76 * sign + "deg) translateZ(10px)", offset: 0.43 },
        { transform: "rotateY(" + -7 * sign + "deg)" },
        { transform: "rotateY(0deg)" },
      ],
      { duration: 720, easing: "cubic-bezier(.33,.7,.29,1)" },
    );
  };
  useEffect(() => {
    if (!intro) return;
    const id = window.setTimeout(() => start(0), 1120);
    return () => clearTimeout(id);
  }, [intro]);
  const controls = app.screens.map(([name], i) => (
    <button key={name} onClick={() => select(i)} aria-pressed={index === i}>
      {name}
    </button>
  ));
  return (
    <section className="apps" id="android-apps">
      <div className="wrap block showcase reveal">
        <div className="appcopy">
          <div className="label">Android apps</div>
          <h2>
            Your rental,
            <br />
            <em>in your pocket.</em>
          </h2>
          <div aria-label="Select app" className="rolepicker" role="group">
            <button aria-pressed={role === "tenant"} onClick={() => setRole("tenant")}>
              Tenant
            </button>
            <button aria-pressed={role === "partner"} onClick={() => setRole("partner")}>
              Partner
            </button>
          </div>
          <div aria-live="polite">
            <h3 id="appname">{app.name}</h3>
            <p id="appdesc">{app.desc}</p>
          </div>
          <div aria-label="Preview screens" id="screenpicker" role="group">
            {controls}
          </div>
          <button
            className="text"
            id="launch"
            onClick={() => {
              device.current?.scrollIntoView({ block: "center" });
              start((i) => i + 1);
            }}
          >
            <svg>
              <use href="#play"></use>
            </svg>
            Play logo intro
          </button>

          <p className="cap">
            Interactive preview with sample data. Download the app for your own account.
          </p>
        </div>
        <div className="stage3d">
          <div id="floatphone">
            <div className="device" id="device" ref={device}>
              <div className="rim"></div>
              <div className="rim"></div>
              <div className="rim"></div>
              <div className="rim"></div>
              <div className="rim"></div>
              <div className="glass">
                <div className="interface" id="interface">
                  <div className="insideTop" role="img" aria-label={app.name}>
                    <img src="/rental-life/r.webp" alt="" />
                    <span aria-hidden="true">
                      entalos{role === "partner" && <small>Partner</small>}
                    </span>
                  </div>
                  <div className="mobilePreview" key={role + index}>
                    <h4>{heading}</h4>
                    {photo && (
                      <div className="miniPhoto">
                        <div className="picture sage" />
                      </div>
                    )}
                    <div className="mobileSum">
                      <small>{info}</small>
                      <b>{value}</b>
                    </div>
                    {rows.map((row) => {
                      const [label, item] = row.split("|");
                      return (
                        <div className="miniLine" key={label}>
                          <span>{label}</span>
                          {item && <b>{item}</b>}
                        </div>
                      );
                    })}
                  </div>
                  <div className="miniNav">{controls}</div>
                </div>
                <div aria-hidden="true" id="splash" key={intro} className={intro ? "run" : ""}>
                  <div className="launchbrand">
                    <img alt="" src="/rental-life/r.webp" />
                    <span>entalos</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="downloads">
          <a href="/downloads/tenant.apk" download type="application/vnd.android.package-archive">
            <img alt="" height="46" src="/rental-life/rentalos.webp" width="46" />
            <span>
              RentalOS<small>Download tenant APK</small>
            </span>
          </a>
          <a href="/downloads/landlord.apk" download type="application/vnd.android.package-archive">
            <img alt="" height="46" src="/rental-life/partner.webp" width="46" />
            <span>
              RentalOS Partner<small>Download landlord APK</small>
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}
