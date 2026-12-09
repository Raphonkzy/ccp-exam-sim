import { lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { AuthProvider } from './context/AuthContext'
import { Layout } from './components/Layout'
import { RequireAuth, RequireAdmin } from './components/RequireAuth'
import Dashboard from './pages/Dashboard'
import NotFound from './pages/NotFound'

const PracticeSetup = lazy(() => import('./pages/PracticeSetup'))
const PracticeSession = lazy(() => import('./pages/PracticeSession'))
const ExamIntro = lazy(() => import('./pages/ExamIntro'))
const ExamRun = lazy(() => import('./pages/ExamRun'))
const Results = lazy(() => import('./pages/Results'))
const History = lazy(() => import('./pages/History'))
const MistakeBank = lazy(() => import('./pages/MistakeBank'))
const WeaknessMap = lazy(() => import('./pages/WeaknessMap'))
const Flashcards = lazy(() => import('./pages/Flashcards'))
const FlashcardRun = lazy(() => import('./pages/FlashcardRun'))
const Browse = lazy(() => import('./pages/Browse'))
const Settings = lazy(() => import('./pages/Settings'))
const Compare = lazy(() => import('./pages/Compare'))
const CompareCard = lazy(() => import('./pages/CompareCard'))
const DevReview = lazy(() => import('./pages/DevReview'))
const DevDashboard = lazy(() => import('./pages/DevDashboard'))

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppProvider>
            <Routes>
              <Route element={<Layout />}>
                <Route index element={<Dashboard />} />
                <Route path="practice" element={<PracticeSetup />} />
                <Route path="practice/run" element={<PracticeSession />} />
                <Route path="exam" element={<ExamIntro />} />
                <Route path="exam/run" element={<ExamRun />} />
                <Route path="results/:id" element={<Results />} />
                <Route path="weakness" element={<WeaknessMap />} />
                <Route path="flashcards" element={<Flashcards />} />
                <Route path="flashcards/run" element={<FlashcardRun />} />
                <Route path="compare" element={<Compare />} />
                <Route path="compare/:id" element={<CompareCard />} />

                <Route path="history" element={<RequireAuth><History /></RequireAuth>} />
                <Route path="mistakes" element={<RequireAuth><MistakeBank /></RequireAuth>} />
                <Route path="browse" element={<RequireAuth><Browse /></RequireAuth>} />
                <Route path="settings" element={<Settings />} />
                <Route path="palette" element={<Navigate to="/settings" replace />} />

                <Route path="dev" element={<RequireAdmin><DevDashboard /></RequireAdmin>} />
                <Route path="dev/review" element={<RequireAdmin><DevReview /></RequireAdmin>} />

                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
        </AppProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
