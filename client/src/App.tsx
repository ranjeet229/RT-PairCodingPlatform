import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home";
import EditorPage from "./pages/EditorPage";

export default function App(): JSX.Element {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/room/:roomId" element={<EditorPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
