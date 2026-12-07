import { Routes, Route, Navigate } from 'react-router';
import { AuthProvider, RequireAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Questions from './pages/Questions.jsx';
import Players from './pages/Players.jsx';
import Games from './pages/Games.jsx';
import GameEditor from './admin/GameEditor.jsx';
import GameReport from './admin/GameReport.jsx';
import Guide from './admin/Guide.jsx';
import Host from './pages/Host.jsx';
import Screen from './pages/Screen.jsx';
import Phone from './pages/Phone.jsx';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/admin/login" element={<Login />} />
        <Route path="/admin" element={<RequireAuth><Layout /></RequireAuth>}>
          <Route index element={<Navigate to="games" replace />} />
          <Route path="questions" element={<Questions />} />
          <Route path="players" element={<Players />} />
          <Route path="games" element={<Games />} />
          <Route path="games/new" element={<GameEditor key="new" />} />
          <Route path="games/:id/edit" element={<GameEditor key="edit" />} />
          <Route path="games/:id/report" element={<GameReport />} />
          <Route path="host/:id" element={<Host />} />
          <Route path="guide" element={<Guide />} />
        </Route>
        {/* מסך ההקרנה פתוח ללא סיסמה */}
        <Route path="/screen/:id" element={<Screen />} />
        <Route path="/dev/phone" element={<RequireAuth><Phone /></RequireAuth>} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AuthProvider>
  );
}
