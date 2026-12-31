import React from "react";
export const SPORT_CONFIG={NBA:{label:"NBA",markets:[{key:"points",label:"Points"},{key:"rebounds",label:"Rebounds"},{key:"assists",label:"Assists"},{key:"threes",label:"Threes"}]},NFL:{label:"NFL",markets:[{key:"passingYards",label:"Passing yards"},{key:"rushingYards",label:"Rushing yards"},{key:"receivingYards",label:"Receiving yards"},{key:"receptions",label:"Receptions"}]}};
export function WorkspaceHeader({sport,title}){return <header className="sp-home-welcome sp-home-welcome-compact"><div><span className="sp-v2-kicker">SMARTPROPS / {SPORT_CONFIG[sport].label}</span><h1>{title}</h1></div></header>}
export function SimulatorMatchup({sport,name,away,home,awayAbbr,homeAbbr,logo,open,onToggle,selected,onTeam,teams,market,onMarket,children}){
return <section className="sp-shared-matchup"><button type="button" className="sp-shared-matchup-head" aria-expanded={open} onClick={onToggle}><span><img src={logo(awayAbbr)} alt="" onError={e=>e.currentTarget.style.visibility="hidden"}/>{awayAbbr||away}</span><b>VS</b><span>{homeAbbr||home}<img src={logo(homeAbbr)} alt="" onError={e=>e.currentTarget.style.visibility="hidden"}/></span><small>{open?"Close":"Open"}</small></button>
{open&&<><div className="sp-shared-tabs" role="tablist" aria-label={name+" teams"}>{teams.map(t=><button type="button" key={t} role="tab" aria-selected={selected===t} onClick={()=>onTeam(t)}>{t}</button>)}</div><div className="sp-shared-tabs" role="tablist" aria-label={selected+" markets"}>{[{key:"All",label:"All props"},...SPORT_CONFIG[sport].markets].map(m=><button type="button" key={m.key} role="tab" aria-selected={market===m.key} onClick={()=>onMarket(m.key)}>{m.label}</button>)}</div><div className="sp-shared-body">{children}</div></>}</section>}

export function ResearchWorkspace({sport,children}){return <div className="sp-research-workspace" data-sport={sport}>{children}</div>}
export function WorkspaceTabs({label,items,value,onChange}){return <div className="sp-shared-tabs" role="tablist" aria-label={label}>{items.map(item=><button type="button" role="tab" key={item.key} aria-selected={value===item.key} onClick={()=>onChange(item.key)}>{item.label}</button>)}</div>}

export function ResearchCard({sport,title,subtitle,tag,metrics=[],evidence,actionLabel,onAction}){
 return <article className="sp-research-card" data-sport={sport}>
  <div className="sp-research-card-head"><div><strong>{title}</strong><small>{subtitle}</small></div>{tag&&<span>{tag}</span>}</div>
  <div className="sp-research-card-metrics">{metrics.map((m,i)=><div key={i}><small>{m.label}</small><b>{m.value??"—"}</b>{m.detail&&<small>{m.detail}</small>}</div>)}</div>
  {evidence&&<p>{evidence}</p>}
  {onAction&&<button type="button" className="sp-research-card-action" onClick={onAction}>{actionLabel||"Open player research"} →</button>}
 </article>;
}
