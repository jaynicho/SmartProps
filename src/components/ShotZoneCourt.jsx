import React, { useMemo } from "react";
import "./ShotZoneCourt.css";

export const SMARTPROPS_RANK_TIERS = [
  { key: "toughest", label: "Toughest", range: "1–5", min: 1, max: 5, color: "#8B0000" },
  { key: "tough", label: "Tough", range: "6–10", min: 6, max: 10, color: "#F28C28" },
  { key: "middle", label: "Middle", range: "11–20", min: 11, max: 20, color: "#e9c65d" },
  { key: "soft", label: "Soft", range: "21–30", min: 21, max: 30, color: "#45c995" },
  { key: "unranked", label: "Unranked", range: null, min: null, max: null, color: "#49a9e8" },
];

const LAYOUT = {
  RA: { label: "Restricted Area", type: "2pt", callout: [34, 28], anchor: [50, 42] },
  Paint: { label: "Paint", type: "2pt", callout: [66, 31], anchor: [56, 50] },
  LC3: { label: "Left Corner 3", type: "3pt", callout: [16, 42], anchor: [22, 50] },
  RC3: { label: "Right Corner 3", type: "3pt", callout: [84, 42], anchor: [78, 50] },
  Mid: { label: "Mid-Range", type: "2pt", callout: [35, 71], anchor: [40, 60] },
  AB3: { label: "Above the Break 3", type: "3pt", callout: [66, 71], anchor: [63, 78] },
};

function tierFor(rank) {
  return SMARTPROPS_RANK_TIERS.find(t => typeof rank === "number" && rank >= (t.min ?? Infinity) && rank <= (t.max ?? -Infinity))
    || SMARTPROPS_RANK_TIERS[4];
}

export default function ShotZoneCourt({ zones = [], filterMode = "all", selectedZoneId = null, onSelectZone }) {
  const normalized = useMemo(() => zones.filter(z => LAYOUT[z.id]).map(z => {
    const layout = LAYOUT[z.id], tier = tierFor(z.rank);
    return { ...z, ...layout, color: z.color || tier.color, difficulty: z.difficulty || tier.label };
  }), [zones]);
  const visible = normalized.filter(z => filterMode === "all" || z.type === filterMode);
  const byId = Object.fromEntries(visible.map(z => [z.id, z]));
  const totalFga = visible.reduce((sum,z) => sum + (Number(z.fga)||0), 0);
  // Rank colors must be solid and identical across every zone in the same tier.
  const fill = id => {
    const z=byId[id]; return z ? { fill:z.color, fillOpacity:1, opacity:1, onClick:()=>onSelectZone?.(z), style:{ fill:z.color, fillOpacity:1, opacity:1, cursor:"pointer", mixBlendMode:"normal" } } : {};
  };
  const callout = (z, mobile=false) => <button key={(mobile?"m-":"d-")+z.id} type="button" className={mobile ? "sz-mobile-card" : "sz-callout"} style={mobile ? {borderLeftColor:z.color} : {left:z.callout[0]+"%",top:z.callout[1]+"%",borderColor:z.color}} onClick={()=>onSelectZone?.(z)}>
    <span className={mobile?"sz-mobile-top":"sz-callout-main"}><strong>{z.label}</strong><span>{z.fgPct == null ? "—" : Number(z.fgPct).toFixed(1)+"%"}</span></span>
    <span className={mobile?"sz-mobile-meta":"sz-callout-sub"}>{z.fga ?? 0} FGA · {z.rank == null ? "Unranked" : "#"+z.rank} · {z.difficulty}</span>
  </button>;
  return <section className="sz-court-shell" aria-label="Shot zone efficiency">
    <header className="sz-court-header"><h2 className="sz-court-title">SHOT ZONE EFFICIENCY</h2><p className="sz-court-subtitle">{visible.length ? totalFga.toLocaleString()+" Total Field Goal Attempts" : "No shot-zone data available"}</p></header>
    <div className="sz-court-stage">
      <svg className="sz-court-svg" viewBox="0 0 1200 620" role="img" aria-label="Perspective basketball half court with six shot zones">
        <defs>
          <linearGradient id="szWoodDeck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b98a55"/><stop offset="1" stopColor="#9c6f3e"/></linearGradient>
          <linearGradient id="szCourtTurf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#e6e9e7"/><stop offset="1" stopColor="#cbd2cf"/></linearGradient>
          <clipPath id="szCourtClip"><polygon points="215,232 985,232 1142,528 58,528"/></clipPath>
          <mask id="szMaskPaint" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="1200" height="620" style={{maskType:"luminance"}}><polygon points="468,232 732,232 792,388 408,388" fill="white"/><path d="M520 232 L680 232 A80 68 0 0 1 520 232Z" fill="black"/></mask>
          <mask id="szMaskMid" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="1200" height="620" style={{maskType:"luminance"}}><path d="M292 232 L908 232 L988 418 Q600 615 212 418Z" fill="white"/><polygon points="468,232 732,232 792,388 408,388" fill="black"/></mask>
          <mask id="szMaskAB3" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="1200" height="620" style={{maskType:"luminance"}}><polygon points="215,232 985,232 1142,528 58,528" fill="white"/><path d="M292 232 L908 232 L988 418 Q600 615 212 418Z" fill="black"/><polygon points="215,232 292,232 212,418 112,418" fill="black"/><polygon points="908,232 985,232 1088,418 988,418" fill="black"/></mask>
        </defs>
        <polygon points="204,218 996,218 1172,554 28,554" fill="url(#szWoodDeck)" stroke="#5e3f20" strokeWidth="2"/>
        <g clipPath="url(#szCourtClip)">
          <polygon points="215,232 985,232 1142,528 58,528" fill="url(#szCourtTurf)"/>
          {byId.AB3 && <polygon points="215,232 985,232 1142,528 58,528" mask="url(#szMaskAB3)" {...fill("AB3")}/>}
          {byId.Mid && <path d="M292 232 L908 232 L988 418 Q600 615 212 418Z" mask="url(#szMaskMid)" {...fill("Mid")}/>}
          {byId.LC3 && <polygon points="215,232 292,232 212,418 112,418" {...fill("LC3")}/>}
          {byId.RC3 && <polygon points="908,232 985,232 1088,418 988,418" {...fill("RC3")}/>}
          {byId.Paint && <polygon points="468,232 732,232 792,388 408,388" mask="url(#szMaskPaint)" {...fill("Paint")}/>}
          {byId.RA && <path d="M520 232 L680 232 A80 68 0 0 1 520 232Z" {...fill("RA")}/>}
          <g fill="none" stroke="#53615b" strokeWidth="3.5" strokeLinejoin="round" pointerEvents="none">
            <polygon points="215,232 985,232 1142,528 58,528"/><polygon points="468,232 732,232 792,388 408,388"/>
            <ellipse cx="600" cy="388" rx="192" ry="44"/><path d="M536 232 A64 46 0 0 0 664 232Z"/>
            <line x1="292" y1="232" x2="212" y2="418"/><line x1="908" y1="232" x2="988" y2="418"/>
            <path d="M212 418 Q600 615 988 418"/><path d="M465 528 A135 52 0 0 1 735 528"/>
          </g>
        </g>
        <g transform="translate(600 174)" pointerEvents="none"><rect x="-66" y="-26" width="132" height="62" rx="3" fill="#19232c" stroke="#d7e0e8" strokeWidth="4"/><rect x="-24" y="2" width="48" height="26" fill="none" stroke="#d7e0e8" strokeWidth="2.5"/><ellipse cx="0" cy="38" rx="22" ry="7" fill="none" stroke="#e07a38" strokeWidth="3.5"/></g>
        <g className="sz-leader-lines" pointerEvents="none">{visible.map(z=><g key={z.id}><line x1={z.callout[0]*12} y1={z.callout[1]*6.2} x2={z.anchor[0]*12} y2={z.anchor[1]*6.2} stroke="#465b65" strokeWidth="2" strokeDasharray="4 3"/><circle cx={z.anchor[0]*12} cy={z.anchor[1]*6.2} r="4" fill={z.color}/></g>)}</g>
      </svg>
      <div className="sz-callouts-desktop">{visible.map(z=>callout(z))}</div>
    </div>
    <div className="sz-callouts-mobile">{visible.map(z=>callout(z,true))}</div>
    <footer className="sz-court-legend">{SMARTPROPS_RANK_TIERS.map(t=><span className="sz-legend-item" key={t.key}><i style={{background:t.color}}/>{t.label}{t.range?" · "+t.range:""}</span>)}<span className="sz-legend-note">Solid fill = defensive rank category</span></footer>
  </section>;
}
