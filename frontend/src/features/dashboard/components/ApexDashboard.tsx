import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { useApexDashboard } from '@/features/tournaments/hooks';
import { RegistrationBadge, RequestState } from '@/features/tournaments/components/RegistrationTools';
import { tournamentDate } from '@/features/tournaments/utils';
import { ArrowUpRight, CalendarCheck, CircleX, Trophy, UserRound, UsersRound, Sparkles } from 'lucide-react';

export default function ApexDashboard() {
  const { t, i18n } = useTranslation('tournaments');
  const query = useApexDashboard();
  const metrics = [
    ['tournaments', 'metricTournaments', Trophy, 'bg-[#173e2d] text-primary', '/manage-tournaments'],
    ['openTournaments', 'metricOpen', CalendarCheck, 'bg-emerald-100 text-emerald-700', '/manage-tournaments?status=INSCRIPTIONS_OUVERTES'],
    ['confirmedRegistrations', 'metricConfirmed', UsersRound, 'bg-blue-100 text-blue-700', '/manage-tournaments/registrations?status=CONFIRMED'],
    ['cancelledRegistrations', 'metricCancelled', CircleX, 'bg-rose-100 text-rose-700', '/manage-tournaments/registrations?status=CANCELLED'],
    ['players', 'metricPlayers', UserRound, 'bg-amber-100 text-amber-700', '/apex-players?tab=players'],
    ['guests', 'metricGuests', UsersRound, 'bg-violet-100 text-violet-700', '/apex-players?tab=guests'],
  ] as const;
  return <div className="space-y-7">
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#123426] via-[#1b4a35] to-[#2d6a4f] p-6 text-white shadow-[0_20px_60px_rgba(18,52,38,0.18)] sm:p-8">
      <div className="absolute -right-20 -top-28 size-80 rounded-full border border-white/10 bg-white/5" />
      <div className="absolute -bottom-16 right-40 size-44 rounded-full bg-primary/20 blur-3xl" />
      <div className="relative flex flex-col gap-7 lg:flex-row lg:items-end lg:justify-between">
        <div><span className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary"><Sparkles size={13} /> APEX Network</span><h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{t('registration.dashboard')}</h1><p className="mt-3 max-w-xl text-sm leading-relaxed text-white/65">{t('registration.free')}</p></div>
        <div className="flex flex-wrap gap-3"><Link to="/manage-tournaments" className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-[#173e2d] shadow-lg transition-transform hover:-translate-y-0.5">{t('page.title')}<ArrowUpRight size={16} /></Link><Link to="/apex-players" className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/15">{t('registration.playersGuests')}<ArrowUpRight size={16} /></Link></div>
      </div>
    </section>
    <RequestState loading={query.isPending} error={query.error} retry={query.refetch} />
    {query.data && !query.isError && <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">{metrics.map(([key, label, Icon, iconClass, to]) => <Link key={key} to={to} className="group/metric block cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"><Card className="relative h-full min-h-36 border-0 bg-white p-5 dark:bg-card dark:ring-border shadow-[0_12px_35px_rgba(21,59,43,0.07)] ring-1 ring-black/5 transition-shadow duration-300 group-hover/metric:shadow-[0_18px_45px_rgba(21,59,43,0.12)]">
        <div className="flex items-start justify-between gap-3"><p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{t(`registration.${label}`)}</p><span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${iconClass}`}><Icon size={18} /></span></div>
        <p className="mt-auto font-serif text-3xl font-semibold text-[#173e2d] dark:text-brand-green">{query.data[key]}</p>
      </Card></Link>)}</div>
      <div className="flex items-center gap-3"><span className="h-7 w-1 rounded-full bg-primary" /><h2 className="font-serif text-2xl font-semibold text-[#173e2d] dark:text-brand-green">{t('registration.recent')}</h2></div>
      <RequestState empty={query.data.recentRegistrations.length === 0} />
      <div className="grid gap-4 lg:grid-cols-2">{query.data.recentRegistrations.map(registration => <Card key={registration.id} className="border-0 bg-white p-5 dark:bg-card dark:ring-border shadow-[0_10px_30px_rgba(21,59,43,0.06)] ring-1 ring-black/5 transition-all hover:shadow-md">
        <div className="flex items-start justify-between gap-4"><div className="flex min-w-0 items-center gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#173e2d]/8 font-serif font-bold text-[#173e2d] dark:text-brand-green">{registration.participantName.charAt(0).toUpperCase()}</span><div className="min-w-0"><p className="title-hover truncate font-semibold text-[#173e2d] dark:text-brand-green">{registration.participantName}</p><p className="mt-0.5 text-xs text-muted-foreground">{tournamentDate(registration.createdAt, i18n.language)}</p></div></div><RegistrationBadge status={registration.status} /></div>
        <Link className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-brand-green transition-colors hover:text-primary" to={`/manage-tournaments/${registration.tournamentId}/participants`}>{registration.tournament.name}<ArrowUpRight size={14} /></Link>
      </Card>)}</div>
    </>}
  </div>;
}
