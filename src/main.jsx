import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

class AppRecovery extends React.Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error("SmartProps rendering error", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return <div style={{minHeight:"100vh",background:"#f3f6fa",color:"#172b42",padding:24,fontFamily:"system-ui"}}>
      <h2>SmartProps could not load this page</h2>
      <p>Reload to retry the dashboard.</p>
      <button style={{padding:"12px 20px",borderRadius:10,border:"1px solid #b8c8d8",background:"#fff",color:"#172b42",fontWeight:700}} onClick={()=>{try{localStorage.removeItem("smartprops-route");sessionStorage.removeItem("smartprops-route");window.history.replaceState(null,"",window.location.href);}catch{} window.location.reload();}}>Reload Home</button>
      <details style={{marginTop:16}}><summary>Technical details</summary><pre style={{whiteSpace:"pre-wrap"}}>{String(this.state.error?.message||this.state.error)}</pre></details>
    </div>;
  }
}
ReactDOM.createRoot(document.getElementById("root")).render(
  <AppRecovery><React.StrictMode><App /></React.StrictMode></AppRecovery>
);
