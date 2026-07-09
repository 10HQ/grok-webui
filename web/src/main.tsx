import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/app.css";

// 不用 StrictMode，避免 dev 双重 effect 反复连 WS
ReactDOM.createRoot(document.getElementById("root")!).render(<App />);
