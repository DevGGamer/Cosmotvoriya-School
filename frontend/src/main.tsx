import { createRoot } from "react-dom/client";
import App from "./App.tsx";
// Self-hosted fonts (cyrillic + latin subsets ship with each weight).
import "@fontsource/nunito/400.css";
import "@fontsource/nunito/600.css";
import "@fontsource/nunito/700.css";
import "@fontsource/nunito/800.css";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/unbounded/500.css";
import "@fontsource/unbounded/700.css";
import "@fontsource/press-start-2p/400.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
