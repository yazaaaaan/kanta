import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { Shell } from './components/Shell'
import { WhatsNewScreen } from './components/WhatsNew'
import { News } from './screens/News'
import { BooksProvider } from './lib/data'
import { I18nProvider } from './lib/i18n'
import { SessionProvider, useSession } from './lib/session'
import { AwaitingApproval, Frame, NoAccess, SetupOwner, SignIn, Splash } from './screens/Auth'
import { InviteForm, Join, JoinWhileSignedIn } from './screens/Invites'
import { Growth } from './screens/Growth'
import { Platform } from './screens/Platform'
import { Activity } from './screens/Activity'
import { Home } from './screens/Home'
import { InwardDetail, InwardForm, InwardList, SortLoad } from './screens/Inward'
import { MaterialForm, Materials, MemberForm, More, RateForm, Rates, Settings, Team } from './screens/Manage'
import { OutwardDetail, OutwardForm, OutwardList } from './screens/Outward'
import { Parties, PartyDetail, PartyForm, PaymentForm } from './screens/Parties'
import { AddStock, MaterialHistory, Stock, StockCorrection } from './screens/Stock'

export function App() {
  return (
    <I18nProvider>
      <SessionProvider>
        <BrowserRouter>
          <Gate />
        </BrowserRouter>
      </SessionProvider>
    </I18nProvider>
  )
}

function Gate() {
  const { status } = useSession()
  if (status === 'loading') return <Splash />
  if (status === 'signedOut')
    return (
      <Routes>
        <Route path="join/:token" element={<Join frame={Frame} />} />
        <Route path="*" element={<SignIn />} />
      </Routes>
    )
  if (status === 'needsOwner') return <SetupOwner />
  if (status === 'awaitingApproval') return <AwaitingApproval />
  if (status === 'noAccess') return <NoAccess />
  return <AppRoutes />
}

/** Routes only some roles may open; others are sent home. */
function Only({ when, children }: { when: boolean; children: ReactNode }) {
  return when ? <>{children}</> : <Navigate to="/" replace />
}

function AppRoutes() {
  const { canSeeMoney, isManager, canManageTeam } = useSession()
  return (
    <BooksProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Home />} />
          <Route path="inward" element={<InwardList />} />
          <Route path="inward/new" element={<InwardForm />} />
          <Route path="inward/:id" element={<InwardDetail />} />
          <Route path="inward/:id/edit" element={<InwardForm />} />
          <Route path="inward/:id/sort" element={<SortLoad />} />
          <Route path="outward" element={<OutwardList />} />
          <Route path="outward/new" element={<OutwardForm />} />
          <Route path="outward/:id" element={<OutwardDetail />} />
          <Route path="outward/:id/edit" element={<OutwardForm />} />
          <Route path="stock" element={<Stock />} />
          <Route
            path="stock/add"
            element={
              <Only when={isManager}>
                <AddStock />
              </Only>
            }
          />
          <Route path="stock/:id" element={<MaterialHistory />} />
          <Route
            path="stock/:id/correct"
            element={
              <Only when={isManager}>
                <StockCorrection />
              </Only>
            }
          />
          <Route path="more" element={<More />} />
          <Route path="activity" element={<Activity />} />
          <Route path="whats-new" element={<WhatsNewScreen />} />
          <Route path="news" element={<News />} />
          <Route path="parties" element={<Parties />} />
          <Route path="parties/new" element={<PartyForm />} />
          <Route
            path="parties/pay"
            element={
              <Only when={canSeeMoney}>
                <PaymentForm />
              </Only>
            }
          />
          <Route path="parties/:id" element={<PartyDetail />} />
          <Route path="parties/:id/edit" element={<PartyForm />} />
          <Route
            path="rates"
            element={
              <Only when={canSeeMoney}>
                <Rates />
              </Only>
            }
          />
          <Route
            path="rates/:id"
            element={
              <Only when={canSeeMoney}>
                <RateForm />
              </Only>
            }
          />
          <Route
            path="materials"
            element={
              <Only when={isManager}>
                <Materials />
              </Only>
            }
          />
          <Route
            path="materials/new"
            element={
              <Only when={isManager}>
                <MaterialForm />
              </Only>
            }
          />
          <Route
            path="materials/:id"
            element={
              <Only when={isManager}>
                <MaterialForm />
              </Only>
            }
          />
          <Route
            path="team"
            element={
              <Only when={canManageTeam}>
                <Team />
              </Only>
            }
          />
          <Route
            path="team/invite"
            element={
              <Only when={canManageTeam}>
                <InviteForm />
              </Only>
            }
          />
          <Route path="join/:token" element={<JoinWhileSignedIn />} />
          <Route
            path="team/new"
            element={
              <Only when={canManageTeam}>
                <MemberForm />
              </Only>
            }
          />
          <Route
            path="team/:id"
            element={
              <Only when={canManageTeam}>
                <MemberForm />
              </Only>
            }
          />
          <Route path="growth" element={<Growth />} />
          <Route path="platform" element={<Platform />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BooksProvider>
  )
}
