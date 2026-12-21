/** A clearly labelled graphic in the absence of verified room media. */
export function RoomMediaPlaceholder({ loading }: { loading: boolean }) {
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden text-center"
      style={{ background: "linear-gradient(135deg, #f9eddf, #f0dcc9)", color: "#793b37" }}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 360 170"
        preserveAspectRatio="xMidYMax slice"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          stroke: "none",
          fill: "none",
        }}
      >
        <circle cx="184" cy="73" r="48" fill="#fffbf3" />
        <path fill="#ecbd91" d="M0 84Q35 67 84 116T195 127T283 102T360 75V170H0Z" opacity=".48" />
        <path fill="#d9a67f" d="M0 128Q51 98 118 139T236 146T360 94V170H0Z" opacity=".48" />
        <g fill="#fff5e7" stroke="#965541" strokeWidth="1.8" strokeLinejoin="round">
          <path d="M118 147V66a62 62 0 0 1 124 0v81h-7V66a55 55 0 0 0-110 0v81Z" />
          <path d="M20 137V92L52 70l32 22v45m-72-40 40-28 41 28m-58 40v-19a8 8 0 1 1 16 0v19m11-29h10v11H62z" />
          <path d="M274 138V81h58v57M270 81h66m-55-1V65h21v15m-15 20V91h9v9zm22 0V91h9v9zm-22 20v-9h9v9zm22 0v-9h9v9z" />
          <path d="M161 88V63l19-16 19 16v25h-38Zm-6-22 25-21 25 21m-30 22V72h10v16" />
        </g>
        <path d="M0 133q60-10 113 2t130 1q66-15 117-6v40H0Z" fill="#c48f6b" />
        <path d="M0 142q72-9 162 3t198-4v29H0Z" fill="#854632" opacity=".68" />
      </svg>
      <span
        className="absolute rounded-full text-xs font-semibold"
        style={{ bottom: "12%", padding: "7px 15px", background: "#fffcf6", color: "#642539" }}
        role={loading ? "status" : undefined}
      >
        {loading ? "Loading room media…" : "No room photos yet"}
      </span>
    </div>
  );
}
