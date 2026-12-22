import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Eye, LoaderCircle, Pencil, Plus, Search, Users, ChevronLeft, ChevronRight, UserCheck, UserX, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import KpiCard from '@/components/shared/KpiCard';
import { useAuthStore } from '@/features/auth/store';
import { clubMembersApi, type CinChanges, type CinSide, type ClubMember, type MemberInput, type MemberMembershipOption, type MemberStatus } from '../api/clubMembers.api';
import { CinDocumentPreview, CinUploadField } from '../components/CinDocumentField';
import { MemberPaymentsSection } from '../components/MemberPaymentsSection';
import { clubSubscriptionsApi } from '../api/clubSubscriptions.api';

const statuses: { value: MemberStatus; label: string; tone: string }[] = [
  { value: 'ACTIF', label: 'Actif', tone: 'border-success/30 bg-success-surface text-success' },
  { value: 'EN_ATTENTE_PAIEMENT', label: 'En attente de paiement', tone: 'border-warning/30 bg-warning-surface text-warning' },
  { value: 'EXPIRE', label: 'Expiré', tone: 'border-border bg-muted text-muted-foreground' },
  { value: 'SUSPENDU', label: 'Suspendu', tone: 'border-destructive/30 bg-danger-surface text-destructive' },
];
const blank: MemberInput = { lastName: '', firstName: '', gender: null, phone: '', email: '', address: '', status: 'ACTIF', membershipId: null, cinNumber: '', birthDate: '', emergencyContactName: '', emergencyContactPhone: '' };
function apiErrorText(error: unknown, fallback: string) {
  const data = (error as { response?: { data?: { message?: string; errors?: Record<string, string[]> } } })?.response?.data;
  return data?.errors ? Object.values(data.errors).flat().join(' ') : data?.message ?? fallback;
}
const formatBirthDate = (value?: string | null) => {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  const today = new Date();
  const age = today.getFullYear() - y - (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d) ? 1 : 0);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} · ${age} ans`;
};
const cinPattern = /^[A-Z]{1,2}\d{3,7}$/;
const normalizeCin = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');
const todayInput = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
const dateInput = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addMonthsWithoutOverflow = (start: string, months: number) => {
  const date = new Date(`${start}T00:00:00`);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return dateInput(date);
};
const money = (amount: number) => `${amount.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH`;

/** The subscription a new adhérent is signed up to, created right after the member record. */
interface NewSubscription { membershipId: string; durationMonths: number; price: number; startDate: string; endDate: string }

function MemberSubscriptionSection({ member, formulas, onRefresh }: { member: ClubMember; formulas: MemberMembershipOption[]; onRefresh: () => void }) {
  const [membershipId, setMembershipId] = useState('');
  const [startDate, setStartDate] = useState(dateInput(new Date()));
  const available = formulas.filter((formula) => formula.clubId === member.clubId);
  const selected = available.find((formula) => formula.id === membershipId);
  const endDate = selected ? addMonthsWithoutOverflow(startDate, selected.durationMonths) : '';
  const createSubscription = useMutation({
    mutationFn: () => {
      if (!selected || !endDate) throw new Error('Sélectionnez une formule active.');
      return clubSubscriptionsApi.create({
        clubMemberId: member.id,
        membershipId: selected.id,
        periodicity: selected.durationMonths < 12 ? 'MONTHLY' : 'YEARLY',
        totalPrice: selected.price.toFixed(2),
        startDate,
        endDate,
        dueDates: [{ dueDate: startDate, amount: selected.price.toFixed(2) }],
      });
    },
    onSuccess: () => { toast.success('Abonnement attribué à l’adhérent.'); setMembershipId(''); onRefresh(); },
    onError: (error) => {
      const response = (error as { response?: { data?: { errors?: Record<string, string[]>; message?: string } } }).response?.data;
      toast.error(response?.errors ? Object.values(response.errors).flat().join(' ') : response?.message ?? 'Impossible d’attribuer cet abonnement.');
    },
  });
  return <section className="space-y-4 rounded-xl border border-border bg-muted/20 p-4 sm:p-5">
    <div><h3 className="font-medium text-foreground">Abonnement de l’adhérent</h3><p className="mt-1 text-sm text-muted-foreground">Attribuez une formule active du club. Le tarif est lu depuis le catalogue et l’échéance reste prévisionnelle.</p></div>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); createSubscription.mutate(); }}>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="member-subscription-formula">Formule active</Label><Select value={membershipId} onValueChange={(id) => setMembershipId(id ?? '')}><SelectTrigger id="member-subscription-formula" className="w-full"><SelectValue>{(id) => id ? available.find((formula) => String(formula.id) === String(id))?.name ?? 'Formule indisponible' : 'Choisir une formule'}</SelectValue></SelectTrigger><SelectContent>{available.map((formula) => <SelectItem key={formula.id} value={formula.id}>{formula.name} · {formula.durationMonths} mois · {money(formula.price)}</SelectItem>)}</SelectContent></Select>{available.length === 0 && <p className="text-xs text-muted-foreground">Aucune formule active n’est configurée pour ce club.</p>}</div>
      <div className="space-y-2"><Label htmlFor="member-subscription-start">Date de début</Label><Input id="member-subscription-start" type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} /></div>
      <div className="space-y-2"><Label htmlFor="member-subscription-end">Date de fin calculée automatiquement</Label><Input id="member-subscription-end" type="date" readOnly aria-readonly="true" value={endDate} className="bg-muted/50" /><p className="text-xs text-muted-foreground">Calculée à partir de la durée de la formule.</p></div>
      {selected && <div className="rounded-lg border border-border bg-card p-3 text-sm sm:col-span-2"><strong className="text-foreground">{selected.name}</strong><span className="text-muted-foreground"> · {selected.durationMonths} mois · </span><strong className="text-brand-green">{money(selected.price)}</strong></div>}
      <div className="sm:col-span-2"><Button type="submit" disabled={!selected || !startDate || createSubscription.isPending}>{createSubscription.isPending && <LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" />}{createSubscription.isPending ? 'Attribution…' : 'Attribuer l’abonnement'}</Button></div>
    </form>
  </section>;
}

const genders: { value: 'MALE' | 'FEMALE'; label: string }[] = [
  { value: 'MALE', label: 'Monsieur' },
  { value: 'FEMALE', label: 'Madame' },
];
const sectionTitle = 'mb-4 text-[11px] font-semibold uppercase tracking-[0.18em] text-brand-ink';
const panel = 'rounded-xl border border-border bg-muted/20 p-4 sm:p-5';

function RequiredMark() {
  return <span aria-hidden="true" className="-ml-1 text-brand-ink">*</span>;
}

function MemberForm({ value, busy, isAdmin, clubs, membershipTypes, onCancel, onSave }: { value: ClubMember | null; busy: boolean; isAdmin: boolean; clubs: { id: string; name: string }[]; membershipTypes: MemberMembershipOption[]; onCancel: () => void; onSave: (data: MemberInput, cin: CinChanges, subscription: NewSubscription | null) => void }) {
  const [startDate, setStartDate] = useState(dateInput(new Date()));
  const [form, setForm] = useState<MemberInput>(value ? { lastName: value.lastName, firstName: value.firstName, gender: value.gender, phone: value.phone ?? '', email: value.email ?? '', address: value.address ?? '', status: value.status, membershipId: value.membershipId, clubId: value.clubId, cinNumber: value.cinNumber ?? '', birthDate: value.birthDate ?? '', emergencyContactName: value.emergencyContactName ?? '', emergencyContactPhone: value.emergencyContactPhone ?? '' } : blank);
  const [cin, setCin] = useState<CinChanges>({});
  const setCinSide = (side: CinSide, file: File | null | undefined) => setCin((old) => { const next = { ...old }; if (file === undefined) delete next[side]; else next[side] = file; return next; });
  const [error, setError] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const phoneInvalid = !/^\d{10}$/.test(form.phone ?? '');
  const phoneError = phoneInvalid && (phoneTouched || submitted) ? 'Le numéro de téléphone doit contenir 10 chiffres.' : '';
  const cinError = form.cinNumber && !cinPattern.test(form.cinNumber) && submitted ? '1 ou 2 lettres suivies de chiffres, par exemple BE123456.' : '';
  const birthError = form.birthDate && form.birthDate >= todayInput() && submitted ? 'La date de naissance doit être antérieure à aujourd’hui.' : '';
  const emergencyPhoneError = form.emergencyContactPhone && !/^\d{10}$/.test(form.emergencyContactPhone) && submitted ? 'Le téléphone du contact doit contenir 10 chiffres.' : '';
  const availableMemberships = membershipTypes.filter((item) => !isAdmin || item.clubId === form.clubId);
  const currentMembership = value?.membershipId && (!isAdmin || form.clubId === value.clubId) && !availableMemberships.some((item) => item.id === value.membershipId)
    ? { id: value.membershipId, name: value.membershipType ?? 'Formule actuelle', price: value.membershipPrice ?? 0, durationMonths: value.membershipDurationMonths ?? 0, clubId: value.clubId, clubName: value.clubName ?? '' }
    : null;
  const selectedMembership = availableMemberships.find((item) => item.id === form.membershipId)
    ?? (currentMembership?.id === form.membershipId ? currentMembership : null);
  // A formula on the fiche is only a label; the contract is the subscription. Opening one here
  // covers creation and the edit of an adhérent who has none yet (an import, or a failed step).
  // Without the loaded list we cannot tell, so we never risk a duplicate contract.
  const openContracts = Array.isArray(value?.subscriptions)
    ? value.subscriptions.filter((item) => item.status !== 'EXPIRED').length
    : -1;
  const opensSubscription = Boolean(selectedMembership) && selectedMembership!.durationMonths > 0 && (!value || openContracts === 0);
  const endDate = opensSubscription && startDate ? addMonthsWithoutOverflow(startDate, selectedMembership!.durationMonths) : '';
  const startDateError = opensSubscription && !startDate && submitted ? 'Choisissez une date de début d’abonnement.' : '';
  const change = (key: Exclude<keyof MemberInput, 'status'>, text: string) => setForm((old) => ({ ...old, [key]: text }));
  return <form onSubmit={(event) => { event.preventDefault(); setSubmitted(true); setError(''); if (!form.lastName.trim() || !form.firstName.trim()) { setError('Le nom et le prénom sont obligatoires.'); return; } if (!form.gender) { setError('Sélectionnez une civilité.'); return; } if (phoneInvalid) return; if ((form.cinNumber && !cinPattern.test(form.cinNumber)) || (form.birthDate && form.birthDate >= todayInput()) || (form.emergencyContactPhone && !/^\d{10}$/.test(form.emergencyContactPhone))) return; if (isAdmin && !form.clubId) { setError('Sélectionnez un club pour cet adhérent.'); return; } if (isAdmin && !value && !form.membershipId) { setError('Choisissez un abonnement actif pour cet adhérent.'); return; } const data = { ...form, lastName: form.lastName.trim(), firstName: form.firstName.trim(), phone: form.phone?.trim() || null, email: form.email?.trim() || null, address: form.address?.trim() || null, cinNumber: form.cinNumber || null, birthDate: form.birthDate || null, emergencyContactName: form.emergencyContactName?.trim() || null, emergencyContactPhone: form.emergencyContactPhone || null }; if (!isAdmin) delete data.clubId; if (opensSubscription && !startDate) return; onSave(data, cin, opensSubscription ? { membershipId: selectedMembership!.id, durationMonths: selectedMembership!.durationMonths, price: selectedMembership!.price, startDate, endDate } : null); }} className="space-y-5">

    {isAdmin && <section aria-labelledby="member-club-title" className={`${panel} space-y-4`}>
      <h3 id="member-club-title" className={sectionTitle}>Club</h3>
      <div className="space-y-2"><Label htmlFor="member-club">Club <RequiredMark /></Label><Select value={form.clubId ?? ''} onValueChange={(value) => value && setForm((old) => ({ ...old, clubId: value, membershipId: null }))}><SelectTrigger id="member-club" className="w-full" aria-required="true"><SelectValue>{(id) => id ? clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible' : 'Choisir un club'}</SelectValue></SelectTrigger><SelectContent>{clubs.map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select></div>
    </section>}

    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-4">
      <section aria-labelledby="member-identity-title" className={`${panel} space-y-4`}>
        <h3 id="member-identity-title" className={sectionTitle}>Identité</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="member-first">Prénom <RequiredMark /></Label><Input id="member-first" autoComplete="given-name" required maxLength={120} value={form.firstName} onChange={(e) => change('firstName', e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="member-last">Nom <RequiredMark /></Label><Input id="member-last" autoComplete="family-name" required maxLength={120} value={form.lastName} onChange={(e) => change('lastName', e.target.value)} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
        <fieldset className="space-y-2">
          <legend className="mb-2 flex items-center gap-2 text-sm font-medium leading-none">Civilité <RequiredMark /></legend>
          <div className="grid grid-cols-2 gap-2">
            {genders.map((option) => <label key={option.value} className="flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-input bg-background px-3 text-sm font-medium text-muted-foreground motion-safe:transition-colors hover:bg-muted/50 hover:text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary/10 has-[:checked]:text-brand-green has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2">
              <input type="radio" name="member-gender" value={option.value} required checked={form.gender === option.value} onChange={() => setForm((old) => ({ ...old, gender: option.value }))} className="sr-only" />
              {option.label}
            </label>)}
          </div>
        </fieldset>
        <div className="space-y-2"><Label htmlFor="member-birth-date">Date de naissance</Label><Input id="member-birth-date" type="date" autoComplete="bday" min="1900-01-02" max={todayInput()} aria-invalid={!!birthError} aria-describedby={birthError ? 'member-birth-date-error' : undefined} value={form.birthDate ?? ''} onChange={(e) => change('birthDate', e.target.value)} />{birthError && <p id="member-birth-date-error" role="alert" className="text-xs text-destructive">{birthError}</p>}</div>
        </div>
      </section>

      <section aria-labelledby="member-contact-title" className={`${panel} space-y-4`}>
        <h3 id="member-contact-title" className={sectionTitle}>Coordonnées</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="member-phone">Téléphone <RequiredMark /></Label><Input id="member-phone" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={20} required placeholder="06XXXXXXXX" aria-invalid={!!phoneError} aria-describedby={phoneError ? 'member-phone-error' : 'member-phone-hint'} value={form.phone ?? ''} onBlur={() => setPhoneTouched(true)} onChange={(e) => change('phone', e.target.value.replace(/\D/g, ''))} />{phoneError ? <p id="member-phone-error" role="alert" className="text-xs text-destructive">{phoneError}</p> : <p id="member-phone-hint" className="text-xs text-muted-foreground">10 chiffres, sans espaces.</p>}</div>
          <div className="space-y-2"><Label htmlFor="member-email">Adresse e-mail</Label><Input id="member-email" type="email" autoComplete="email" maxLength={255} placeholder="nom@exemple.com" value={form.email ?? ''} onChange={(e) => change('email', e.target.value)} /></div>
        </div>
        <div className="space-y-2"><Label htmlFor="member-address">Adresse</Label><Textarea id="member-address" autoComplete="street-address" maxLength={2000} rows={2} className="min-h-16 resize-y" value={form.address ?? ''} onChange={(e) => change('address', e.target.value)} /></div>
      </section>

      <section aria-labelledby="member-emergency-title" className={`${panel} space-y-4`}>
        <h3 id="member-emergency-title" className={sectionTitle}>Contact d’urgence</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="member-emergency-name">Nom du contact</Label><Input id="member-emergency-name" autoComplete="off" maxLength={120} placeholder="Prénom et nom" value={form.emergencyContactName ?? ''} onChange={(e) => change('emergencyContactName', e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="member-emergency-phone">Téléphone du contact</Label><Input id="member-emergency-phone" type="tel" inputMode="numeric" autoComplete="off" maxLength={10} placeholder="06XXXXXXXX" aria-invalid={!!emergencyPhoneError} aria-describedby={emergencyPhoneError ? 'member-emergency-phone-error' : undefined} value={form.emergencyContactPhone ?? ''} onChange={(e) => change('emergencyContactPhone', e.target.value.replace(/\D/g, ''))} />{emergencyPhoneError && <p id="member-emergency-phone-error" role="alert" className="text-xs text-destructive">{emergencyPhoneError}</p>}</div>
        </div>
      </section>
      </div>
      <div className="space-y-4">
      <section aria-labelledby="member-cin-title" className={`${panel} space-y-4`}>
        <h3 id="member-cin-title" className={sectionTitle}>Pièce d’identité (CIN)</h3>
        <div className="space-y-2"><Label htmlFor="member-cin">Numéro CIN</Label><Input id="member-cin" autoComplete="off" spellCheck={false} maxLength={9} placeholder="BE123456" className="uppercase tracking-wide placeholder:normal-case" aria-invalid={!!cinError} aria-describedby={cinError ? 'member-cin-error' : 'member-cin-hint'} value={form.cinNumber ?? ''} onChange={(e) => change('cinNumber', normalizeCin(e.target.value))} />{cinError ? <p id="member-cin-error" role="alert" className="text-xs text-destructive">{cinError}</p> : <p id="member-cin-hint" className="text-xs text-muted-foreground">Facultatif. Lettres et chiffres, sans espaces.</p>}</div>
        <div className="space-y-2">
          <p className="text-sm font-medium leading-none">Copie de la CIN</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <CinUploadField side="front" memberId={value?.id} existing={value?.cinFront} value={cin.front} disabled={busy} onChange={(file) => setCinSide('front', file)} />
            <CinUploadField side="back" memberId={value?.id} existing={value?.cinBack} value={cin.back} disabled={busy} onChange={(file) => setCinSide('back', file)} />
          </div>
          <p className="text-xs text-muted-foreground">Document confidentiel, visible uniquement par les responsables du club et les administrateurs.</p>
        </div>
      </section>

      <section aria-labelledby="member-membership-title" className={`${panel} space-y-4`}>
        <h3 id="member-membership-title" className={sectionTitle}>Adhésion</h3>
        {(isAdmin || membershipTypes.length > 0) && (
          <div className="space-y-2">
            <Label htmlFor="member-membership">Abonnement {isAdmin && !value && <RequiredMark />}</Label>
            <Select value={form.membershipId ?? (isAdmin ? '' : 'AUCUN')} onValueChange={(value) => value && setForm((old) => ({ ...old, membershipId: value === 'AUCUN' ? null : value }))}>
              <SelectTrigger id="member-membership" className="w-full" aria-required={isAdmin && !value}><SelectValue>{(id) => !id || id === 'AUCUN' ? (isAdmin ? 'Choisir une formule active' : 'Aucun abonnement associé') : (availableMemberships.find((item) => String(item.id) === String(id)) ?? currentMembership)?.name ?? 'Formule indisponible'}</SelectValue></SelectTrigger>
              <SelectContent>
                {!isAdmin && <SelectItem value="AUCUN">Aucun abonnement associé</SelectItem>}
                {availableMemberships.map((item) => <SelectItem key={item.id} value={item.id}>{item.name} · {item.durationMonths === 12 ? '1 an' : item.durationMonths === 24 ? '2 ans' : `${item.durationMonths} mois`} · {item.price} DH</SelectItem>)}
                {currentMembership && <SelectItem value={currentMembership.id}>{currentMembership.name} · formule actuelle</SelectItem>}
              </SelectContent>
            </Select>
            {selectedMembership && <p className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-muted-foreground"><span>{selectedMembership.name} · {selectedMembership.durationMonths === 12 ? '1 an (12 mois)' : selectedMembership.durationMonths === 24 ? '2 ans (24 mois)' : `${selectedMembership.durationMonths} mois`}</span><span className="font-semibold text-brand-green">{selectedMembership.price} DH</span></p>}
            {opensSubscription && <div className="grid gap-4 sm:grid-cols-2">
              <p className="sm:col-span-2 text-xs text-muted-foreground">{value ? 'Cet adhérent n’a encore aucun contrat : enregistrer ouvrira l’abonnement ci-dessous.' : 'Cette formule ouvrira un abonnement à l’enregistrement.'}</p>
              <div className="space-y-2"><Label htmlFor="member-subscription-start">Date de début <RequiredMark /></Label><Input id="member-subscription-start" type="date" required value={startDate} aria-invalid={!!startDateError} aria-describedby={startDateError ? 'member-subscription-start-error' : undefined} onChange={(e) => setStartDate(e.target.value)} />{startDateError && <p id="member-subscription-start-error" role="alert" className="text-xs text-destructive">{startDateError}</p>}</div>
              <div className="space-y-2"><Label htmlFor="member-subscription-end">Date de fin</Label><Input id="member-subscription-end" type="date" readOnly aria-readonly="true" tabIndex={-1} value={endDate} className="bg-muted/50" aria-describedby="member-subscription-end-hint" /><p id="member-subscription-end-hint" className="text-xs text-muted-foreground">Calculée depuis la durée de la formule.</p></div>
            </div>}
            {value && openContracts > 0 && <p className="text-xs text-muted-foreground">Cet adhérent a déjà {openContracts > 1 ? `${openContracts} abonnements en cours` : 'un abonnement en cours'}. Changer la formule ici ne modifie pas le contrat : gérez-le depuis sa fiche.</p>}
            {isAdmin && availableMemberships.length === 0 && <p className="text-xs text-muted-foreground">Aucune formule active n’est configurée pour ce club. Configurez-la dans le catalogue des abonnements avant d’ajouter l’adhérent.</p>}
          </div>
        )}
        <div className="space-y-2"><Label htmlFor="member-status">Statut de l’adhérent</Label><Select value={form.status} onValueChange={(value) => value && setForm((old) => ({ ...old, status: value as MemberStatus }))}><SelectTrigger id="member-status" className="w-full"><SelectValue>{(status) => statuses.find((s) => s.value === status)?.label ?? 'Choisir un statut'}</SelectValue></SelectTrigger><SelectContent>{statuses.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent></Select></div>
      </section>

      </div>
    </div>
    {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-danger-surface px-3 py-2 text-sm text-destructive">{error}</p>}
    <DialogFooter className="sticky -bottom-5 z-10 bg-muted sm:-bottom-6"><Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Annuler</Button><Button type="submit" disabled={busy} aria-busy={busy}>{busy && <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" />}{busy ? 'Enregistrement…' : value ? 'Enregistrer les modifications' : 'Ajouter l’adhérent'}</Button></DialogFooter>
  </form>;
}

export default function ClubMembersPage() {
  const cache = useQueryClient();
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('TOUS');
  const [membershipId, setMembershipId] = useState('TOUS');
  const [clubId, setClubId] = useState('TOUS');
  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<'create' | 'edit' | 'detail' | null>(null);
  const [selected, setSelected] = useState<ClubMember | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState(false);
  const query = useQuery({ queryKey: ['club-members', isAdmin, search, status, membershipId, clubId, page], queryFn: () => clubMembersApi.list({ search, status: status === 'TOUS' ? '' : status, membershipId: membershipId === 'TOUS' ? '' : membershipId, ...(isAdmin && clubId !== 'TOUS' ? { clubId } : {}), page, perPage: 10 }) });
  const mutation = useMutation({
    mutationFn: async ({ data, cin, subscription }: { data: MemberInput; cin: CinChanges; subscription: NewSubscription | null }) => {
      const saved = mode === 'edit' && selected ? await clubMembersApi.update(selected.id, data) : await clubMembersApi.create(data);
      // The member is saved first; the following steps report failures without undoing the save.
      const failures: string[] = [];
      if (subscription) {
        try {
          await clubSubscriptionsApi.create({
            clubMemberId: saved.id,
            membershipId: subscription.membershipId,
            periodicity: subscription.durationMonths < 12 ? 'MONTHLY' : 'YEARLY',
            totalPrice: subscription.price.toFixed(2),
            startDate: subscription.startDate,
            endDate: subscription.endDate,
            dueDates: [{ dueDate: subscription.startDate, amount: subscription.price.toFixed(2) }],
          });
        } catch (error) {
          failures.push(`abonnement : ${apiErrorText(error, 'échec de la création')}`);
        }
      }
      for (const side of ['front', 'back'] as const) {
        const change = cin[side];
        if (change === undefined) continue;
        try {
          if (change) await clubMembersApi.uploadCin(saved.id, side, change);
          else await clubMembersApi.deleteCin(saved.id, side);
        } catch (error) {
          failures.push(`${side === 'front' ? 'recto' : 'verso'} : ${apiErrorText(error, 'échec de l’envoi')}`);
        }
      }
      return failures;
    },
    onSuccess: async (failures) => {
      await cache.invalidateQueries({ queryKey: ['club-members'] });
      await cache.invalidateQueries({ queryKey: ['club-subscriptions'] });
      if (failures.length) toast.error(`Adhérent enregistré, mais une étape a échoué (${failures.join(' ; ')}). Reprenez-la depuis sa fiche.`, { duration: 10_000 });
      else toast.success(mode === 'edit' ? 'Adhérent mis à jour.' : 'Adhérent ajouté.');
      setMode(null); setSelected(null);
    },
    onError: (error: unknown) => { toast.error(apiErrorText(error, 'Une erreur est survenue.')); },
  });
  const pageCount = query.data?.lastPage ?? 1;
  const hasFilters = Boolean(search) || status !== 'TOUS' || membershipId !== 'TOUS' || (isAdmin && clubId !== 'TOUS');
  const activeCount = useMemo(() => statuses.find((s) => s.value === status)?.label, [status]);
  const openDetail = async (member: ClubMember) => {
    setSelected(member);
    setMode('detail');
    setDetailLoading(true);
    setDetailError(false);
    try {
      setSelected(await clubMembersApi.get(member.id));
    } catch {
      setDetailError(true);
    } finally {
      setDetailLoading(false);
    }
  };
  return <div className="flex flex-col gap-6">
    <header className="flex flex-col gap-5 rounded-2xl border border-forest bg-forest px-5 py-6 text-on-forest shadow-panel sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-8"><div><p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-highlight">{isAdmin ? 'Administration Teepal' : 'Espace club'}</p><h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">Gestion des adhérents</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-on-forest-muted">{isAdmin ? 'Consultez et gérez les adhérents de tous les clubs.' : 'Consultez et mettez à jour les fiches des membres de votre club.'}</p></div><Button className="w-full shrink-0 bg-button-gold text-primary-foreground shadow-sm hover:bg-button-gold-hover sm:w-auto" onClick={() => { setSelected(null); setMode('create'); }}><Plus aria-hidden="true" /> Ajouter un adhérent</Button></header>
    <section aria-label="Statistiques des adhérents" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <KpiCard premium label="Total des adhérents" value={query.data?.summary.total ?? '—'} icon={Users} />
      <KpiCard premium label="Adhérents actifs" value={query.data?.summary.active ?? '—'} icon={UserCheck} />
      <KpiCard premium label="Adhérents inactifs" value={query.data?.summary.inactive ?? '—'} icon={UserX} />
      <KpiCard premium label="Nouveaux ce mois" value={query.data?.summary.newThisMonth ?? '—'} icon={UserPlus} />
    </section>
    <Card className="overflow-hidden rounded-2xl border-border bg-card shadow-panel">
      <div className="flex flex-col gap-3 border-b border-border bg-surface-elevated p-4 sm:flex-row sm:flex-wrap sm:items-center sm:p-5">
        <div className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" /><Input aria-label="Rechercher par nom, téléphone ou e-mail" placeholder="Rechercher un adhérent…" className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
        {isAdmin && <Select value={clubId} onValueChange={(value) => { if (value) { setClubId(value); setMembershipId('TOUS'); setPage(1); } }}><SelectTrigger aria-label="Filtrer par club" className="w-full sm:w-56"><SelectValue>{(id) => !id || id === 'TOUS' ? 'Tous les clubs' : query.data?.clubs.find((club) => String(club.id) === String(id))?.name ?? 'Club indisponible'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les clubs</SelectItem>{(query.data?.clubs ?? []).map((club) => <SelectItem key={club.id} value={club.id}>{club.name}</SelectItem>)}</SelectContent></Select>}
        <Select value={status} onValueChange={(value) => { if (value) { setStatus(value); setPage(1); } }}><SelectTrigger aria-label="Filtrer par statut" className="w-full sm:w-56"><SelectValue>{(id) => statuses.find((item) => item.value === id)?.label ?? 'Tous les statuts'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les statuts</SelectItem>{statuses.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectContent></Select>
        <Select value={membershipId} onValueChange={(value) => { if (value) { setMembershipId(value); setPage(1); } }}><SelectTrigger aria-label="Filtrer par type d’abonnement" className="w-full sm:w-56"><SelectValue>{(id) => !id || id === 'TOUS' ? 'Tous les abonnements' : query.data?.membershipTypes.find((item) => String(item.id) === String(id))?.name ?? 'Abonnement indisponible'}</SelectValue></SelectTrigger><SelectContent><SelectItem value="TOUS">Tous les abonnements</SelectItem>{(query.data?.membershipTypes ?? []).filter((item) => !isAdmin || clubId === 'TOUS' || item.clubId === clubId).map((item) => <SelectItem key={item.id} value={item.id}>{isAdmin ? `${item.name} · ${item.clubName}` : item.name}</SelectItem>)}</SelectContent></Select>
      </div>
      {query.isLoading ? <div role="status" className="flex min-h-56 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 motion-safe:animate-spin" aria-hidden="true" /> Chargement des adhérents…</div> : query.isError ? <div className="p-10 text-center"><p role="alert" className="text-sm text-destructive">Impossible de charger les adhérents.</p><Button className="mt-4" variant="outline" onClick={() => void query.refetch()}>Réessayer</Button></div> : !query.data?.items.length ? <div className="flex min-h-64 flex-col items-center justify-center px-6 text-center"><span className="mb-3 grid size-12 place-items-center rounded-full bg-action-muted text-action-ink"><Users aria-hidden="true" /></span><h2 className="font-medium text-foreground">{hasFilters ? 'Aucun résultat' : 'Aucun adhérent pour le moment'}</h2><p className="mt-1 max-w-sm text-sm text-muted-foreground">{hasFilters ? 'Modifiez la recherche ou le filtre pour afficher des fiches.' : 'Ajoutez le premier adhérent pour commencer votre registre.'}</p></div> : <><div className="space-y-3 p-3 lg:hidden">{query.data.items.map((member) => { const badge = statuses.find((s) => s.value === member.status)!; return <article key={member.id} className="rounded-xl border border-border bg-surface p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate font-medium text-foreground">{member.fullName}</h2><p className="mt-1 break-all text-xs text-muted-foreground">{member.email || 'E-mail non renseigné'}</p>{isAdmin && <p className="mt-1 truncate text-xs text-muted-foreground">{member.clubName}</p>}</div><Badge className={badge.tone}>{badge.label}</Badge></div><div className="mt-3 grid grid-cols-2 gap-2 text-sm"><span className="truncate text-muted-foreground">{member.phone || 'Téléphone non renseigné'}</span><span className="truncate text-right text-muted-foreground">{member.membershipType || 'Sans abonnement'}</span></div><div className="mt-3 flex justify-end gap-2 border-t border-border pt-2"><Button variant="outline" size="sm" onClick={() => void openDetail(member)}><Eye aria-hidden="true" /> Consulter</Button><Button variant="outline" size="sm" onClick={() => { setSelected(member); setMode('edit'); }}><Pencil aria-hidden="true" /> Modifier</Button></div></article>; })}</div><div className="hidden overflow-x-auto lg:block"><table className="w-full min-w-[900px] text-left text-sm"><thead className="bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Nom complet</th><th className="px-5 py-3 font-medium">Civilit&#233;</th><th className="px-5 py-3 font-medium">Téléphone</th><th className="px-5 py-3 font-medium">E-mail</th>{isAdmin && <th className="px-5 py-3 font-medium">Club</th>}<th className="px-5 py-3 font-medium">Statut</th><th className="px-5 py-3 font-medium">Abonnement</th><th className="px-5 py-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-border">{query.data.items.map((member) => { const badge = statuses.find((s) => s.value === member.status)!; return <tr key={member.id} className="hover:bg-muted/30"><td className="px-5 py-4 font-medium text-foreground">{member.fullName}</td><td className="px-5 py-4 text-muted-foreground">{member.gender === 'MALE' ? 'Monsieur' : member.gender === 'FEMALE' ? 'Madame' : '—'}</td><td className="px-5 py-4 text-muted-foreground">{member.phone || '—'}</td><td className="px-5 py-4 text-muted-foreground">{member.email || '—'}</td>{isAdmin && <td className="px-5 py-4 text-muted-foreground">{member.clubName || '—'}</td>}<td className="px-5 py-4"><Badge className={badge.tone}>{badge.label}</Badge></td><td className="px-5 py-4 text-muted-foreground">{member.membershipType || '—'}</td><td className="px-5 py-4"><div className="flex justify-end gap-1"><Button variant="ghost" size="icon" aria-label={`Consulter ${member.fullName}`} onClick={() => void openDetail(member)}><Eye aria-hidden="true" /></Button><Button variant="ghost" size="icon" aria-label={`Modifier ${member.fullName}`} onClick={() => { setSelected(member); setMode('edit'); }}><Pencil aria-hidden="true" /></Button></div></td></tr>; })}</tbody></table></div><footer className="flex flex-col gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between"><span>{query.data.total} adhérent{query.data.total > 1 ? 's' : ''}{activeCount ? ` · ${activeCount}` : ''}</span><div className="flex items-center justify-between gap-3 sm:justify-end"><span>Page {query.data.currentPage} sur {pageCount}</span><div className="flex gap-1"><Button variant="outline" size="icon" aria-label="Page précédente" disabled={page <= 1} onClick={() => setPage((n) => n - 1)}><ChevronLeft aria-hidden="true" /></Button><Button variant="outline" size="icon" aria-label="Page suivante" disabled={page >= pageCount} onClick={() => setPage((n) => n + 1)}><ChevronRight aria-hidden="true" /></Button></div></div></footer></>}
    </Card>
    <Dialog open={mode !== null} onOpenChange={(open) => { if (!open && !mutation.isPending) { setMode(null); setSelected(null); } }}><DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl border-border shadow-overlay sm:max-w-[min(48rem,calc(100%-2rem))] lg:max-w-[min(64rem,calc(100%-2rem))]"><DialogHeader><DialogTitle>{mode === 'detail' ? 'Fiche adhérent' : mode === 'edit' ? 'Modifier un adhérent' : 'Ajouter un adhérent'}</DialogTitle><DialogDescription>{mode === 'detail' ? 'Coordonnées et informations disponibles sur cet adhérent.' : 'Les champs marqués d’un astérisque sont obligatoires.'}</DialogDescription></DialogHeader>{mode === 'detail' && selected ? detailLoading ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">Chargement de la fiche...</p> : detailError ? <div className="space-y-4"><p role="alert" className="text-sm text-destructive">Impossible de charger la fiche adhérent.</p><Button variant="outline" onClick={() => void openDetail(selected)}>Réessayer</Button></div> : <div className="space-y-5"><dl className="grid gap-4 sm:grid-cols-2">{[['Prénom', selected.firstName], ['Nom', selected.lastName], ['Civilité', selected.gender === 'MALE' ? 'Monsieur (Homme)' : selected.gender === 'FEMALE' ? 'Madame (Femme)' : null], ['Date de naissance', formatBirthDate(selected.birthDate)], ['Numéro CIN', selected.cinNumber], ['Téléphone', selected.phone], ['E-mail', selected.email], ['Adresse', selected.address], ['Contact d’urgence', [selected.emergencyContactName, selected.emergencyContactPhone].filter(Boolean).join(' · ')], ['Club', selected.clubName], ['Abonnement', selected.membershipType]].map(([label, value]) => <div key={label}><dt className="text-xs font-medium text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm text-foreground">{value || 'Non renseigné'}</dd></div>)}</dl><section aria-labelledby="member-cin-title" className="space-y-2"><h3 id="member-cin-title" className="text-sm font-medium">Copie de la CIN</h3>{selected.cinFront || selected.cinBack ? <div className="grid gap-4 sm:grid-cols-2">{(['front', 'back'] as const).map((side) => { const doc = side === 'front' ? selected.cinFront : selected.cinBack; return doc ? <CinDocumentPreview key={side} memberId={selected.id} side={side} document={doc} /> : <div key={side} className="space-y-1.5"><p className="text-xs font-medium text-muted-foreground">{side === 'front' ? 'Recto' : 'Verso'}</p><div className="flex aspect-[1.58] items-center justify-center rounded-lg border border-dashed border-border text-xs text-muted-foreground">Non fourni</div></div>; })}</div> : <p className="text-sm text-muted-foreground">Aucune copie de CIN enregistrée.</p>}</section><MemberSubscriptionSection member={selected} formulas={query.data?.membershipTypes ?? []} onRefresh={() => void openDetail(selected)} /><MemberPaymentsSection member={selected} onRefresh={() => void openDetail(selected)} /><div><p className="mb-2 text-sm font-medium">Statut actuel</p><Badge className={statuses.find((s) => s.value === selected.status)?.tone}>{statuses.find((s) => s.value === selected.status)?.label}</Badge></div><section><h3 className="mb-2 text-sm font-medium">Historique disponible</h3>{selected.history.length ? <ul className="space-y-2">{selected.history.map((entry) => <li key={entry.id} className="rounded-xl border border-border p-3 text-sm"><p className="font-medium">{entry.planName}</p><p className="mt-1 text-muted-foreground">{entry.status} · Paiement : {entry.paymentStatus}</p><p className="text-xs text-muted-foreground">{entry.startDate || '—'} – {entry.endDate || '—'}</p></li>)}</ul> : <p className="text-sm text-muted-foreground">Aucun historique associé à cette fiche.</p>}</section><DialogFooter><Button variant="outline" onClick={() => setMode(null)}>Fermer</Button><Button onClick={() => setMode('edit')}>Modifier</Button></DialogFooter></div> : mode ? <MemberForm value={mode === 'edit' ? selected : null} busy={mutation.isPending} isAdmin={isAdmin} clubs={query.data?.clubs ?? []} membershipTypes={query.data?.membershipTypes ?? []} onCancel={() => setMode(null)} onSave={(data, cin, subscription) => mutation.mutate({ data, cin, subscription })} /> : null}</DialogContent></Dialog>
  </div>;
}
