import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { getApiErrorMessage } from '@/lib/apiError';
import { clubApi } from '@/api/endpoints/club.api';
import type { Club } from '@/features/clubs/types';

type ResponsibleForm = { firstName: string; lastName: string; email: string; phone: string; temporaryPassword: string };
const blank: ResponsibleForm = { firstName: '', lastName: '', email: '', phone: '', temporaryPassword: '' };

export default function ClubResponsibleDialog({ club, open, onOpenChange }: { club: Club | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const desktop = useMediaQuery('(min-width: 768px)');
  const queryClient = useQueryClient();
  const assigned = Boolean(club?.ownerId);
  const [form, setForm] = useState<ResponsibleForm>(blank);
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (!open) return;
    setForm({
      firstName: club?.ownerName?.split(' ')[0] ?? '',
      lastName: club?.ownerName?.split(' ').slice(1).join(' ') ?? '',
      email: club?.ownerEmail ?? '',
      phone: club?.ownerPhone ?? '',
      temporaryPassword: '',
    });
    setNewPassword('');
  }, [club, open]);

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ['searchClubs'] }),
    queryClient.invalidateQueries({ queryKey: ['getAllManagers'] }),
  ]);
  const save = useMutation({
    mutationFn: () => assigned
      ? clubApi.updateResponsible(club!.id, { firstName: form.firstName, lastName: form.lastName, email: form.email, phone: form.phone })
      : clubApi.createResponsible(club!.id, { ...form, status: 'ACTIVE' }),
    onSuccess: () => { void refresh(); toast.success(assigned ? 'Informations du responsable mises à jour.' : 'Compte responsable créé et affecté.'); onOpenChange(false); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });
  const reset = useMutation({
    mutationFn: () => clubApi.resetResponsiblePassword(club!.id, newPassword),
    onSuccess: () => { setNewPassword(''); toast.success('Mot de passe temporaire réinitialisé.'); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });
  const status = useMutation({
    mutationFn: () => clubApi.setResponsibleStatus(club!.id, club?.ownerStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'),
    onSuccess: () => { void refresh(); toast.success('Statut du compte responsable mis à jour.'); },
    onError: error => toast.error(getApiErrorMessage(error)),
  });

  const submit = (event: FormEvent) => { event.preventDefault(); if (!save.isPending) save.mutate(); };
  if (!club) return null;

  const formBody = <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5"><Label htmlFor="responsible-first-name">Prénom</Label><Input id="responsible-first-name" autoComplete="given-name" value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} required maxLength={120} /></div>
      <div className="space-y-1.5"><Label htmlFor="responsible-last-name">Nom</Label><Input id="responsible-last-name" autoComplete="family-name" value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} required maxLength={120} /></div>
    </div>
    <div className="space-y-1.5"><Label htmlFor="responsible-email">Adresse e-mail</Label><Input id="responsible-email" type="email" autoComplete="email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required maxLength={255} /></div>
    <div className="space-y-1.5"><Label htmlFor="responsible-phone">Téléphone</Label><Input id="responsible-phone" type="tel" autoComplete="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} maxLength={50} /></div>
    {!assigned && <div className="space-y-1.5"><Label htmlFor="responsible-password">Mot de passe temporaire</Label><Input id="responsible-password" type="password" autoComplete="new-password" value={form.temporaryPassword} onChange={e => setForm({ ...form, temporaryPassword: e.target.value })} required minLength={12} maxLength={255} /><p className="text-xs text-muted-foreground">12 caractères minimum. Communiquez-le au responsable par un canal sûr.</p></div>}
    <DialogFooter><Button type="button" variant="outline" disabled={save.isPending} onClick={() => onOpenChange(false)}>Annuler</Button><Button type="submit" disabled={save.isPending} aria-busy={save.isPending}>{save.isPending ? 'Enregistrement…' : assigned ? 'Enregistrer' : 'Créer le responsable'}</Button></DialogFooter>
  </form>;

  const content = <div className="space-y-5">
    <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm text-muted-foreground">Club : <span className="font-semibold text-foreground">{club.name}</span></p>
    {formBody}
    {assigned && <>
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-sm font-semibold">Mot de passe</h3>
        <div className="flex flex-col gap-2 sm:flex-row"><Input type="password" autoComplete="new-password" aria-label="Nouveau mot de passe temporaire" placeholder="12 caractères minimum" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={12} maxLength={255} /><Button type="button" variant="outline" disabled={reset.isPending || newPassword.length < 12} onClick={() => reset.mutate()}>{reset.isPending ? 'Réinitialisation…' : 'Réinitialiser'}</Button></div>
      </section>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4"><div><p className="text-sm font-semibold">Compte {club.ownerStatus === 'ACTIVE' ? 'actif' : 'inactif'}</p><p className="text-xs text-muted-foreground">Un compte inactif ne peut plus se connecter.</p></div><Button type="button" variant="outline" disabled={status.isPending} onClick={() => status.mutate()}>{club.ownerStatus === 'ACTIVE' ? 'Désactiver' : 'Réactiver'}</Button></div>
    </>}
  </div>;

  return desktop ? <Dialog open={open} onOpenChange={onOpenChange}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{assigned ? 'Gérer le responsable' : 'Créer un responsable'}</DialogTitle><DialogDescription>{assigned ? 'Modifiez le compte affecté à ce club, son accès ou son mot de passe.' : 'Créez un compte CLUB_MANAGER rattaché exclusivement à ce club.'}</DialogDescription></DialogHeader>{content}</DialogContent></Dialog>
    : <Drawer open={open} onOpenChange={onOpenChange}><DrawerContent className="max-h-[92dvh]"><DrawerHeader><DrawerTitle>{assigned ? 'Gérer le responsable' : 'Créer un responsable'}</DrawerTitle></DrawerHeader><div className="overflow-y-auto px-4 pb-6">{content}</div></DrawerContent></Drawer>;
}
