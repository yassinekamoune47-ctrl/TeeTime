import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Button } from '@/components/ui/button';
import {useEffect, useState} from "react";
import {useTranslation} from "react-i18next";
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from "@/components/ui/select.tsx";
import type {ManagerListProps} from "@/features/manager/types.ts";
import {useDataManagers} from "@/features/admin/hooks/useDataManagers.ts";
import type {Club} from "@/features/clubs/types.ts";
import {useReassignManager} from "@/features/admin/hooks/useReassignManager.ts";

export default function AssignManagerDialog({isDesktop, assignOpen, setAssignOpen, selectedClub}: {isDesktop?: boolean, assignOpen: boolean, setAssignOpen: (open: boolean) => void, selectedClub: Club | null}) {
    const { t } = useTranslation('app');
    const { data } = useDataManagers();

    const reassignManager = useReassignManager()

    const managers : ManagerListProps[] = data?.pages.flatMap(p => p) ?? [];
    const availableManagers = managers.filter(manager => !manager.clubId || manager.clubId === selectedClub?.id);

    const [selectedManagerId, setSelectedManagerId] = useState<string | null>(selectedClub?.ownerId || null);

    useEffect(() => setSelectedManagerId(selectedClub?.ownerId ?? null), [selectedClub?.id, selectedClub?.ownerId, assignOpen]);

    const handleAssignManager = () => {
        reassignManager.mutate(
            {
                clubId: selectedClub?.id,
                managerId: selectedManagerId,
            },
            {
                onSuccess: () => {
                    setAssignOpen(false); // close dialog
                },
            }
        )
    };

    const selectedManager = managers.find((m) => m.id === selectedManagerId);
    const form = <>
        <p className="text-sm text-muted-foreground">Seuls les responsables sans club affecté sont proposés. Le responsable actuel peut être conservé.</p>
        <Select value={selectedManagerId ?? undefined} onValueChange={(v) => setSelectedManagerId(v)}>
            <SelectTrigger className="w-full border-border" aria-label="Responsable du club">
                <SelectValue placeholder={t('clubsManagement.form.noOwner')}>
                    {selectedManager ? `${selectedManager.firstName} ${selectedManager.lastName}` : undefined}
                </SelectValue>
            </SelectTrigger>
            <SelectContent>
                {availableManagers.map((m: ManagerListProps) => <SelectItem key={m.id} value={m.id}>{m.firstName} {m.lastName}</SelectItem>)}
            </SelectContent>
        </Select>
        <DialogFooter className="gap-2">
            <Button variant="outline" className="flex-1 border-border" onClick={() => setAssignOpen(false)}>Annuler</Button>
            <Button className="flex-1" disabled={!selectedManagerId || reassignManager.isPending} aria-busy={reassignManager.isPending} onClick={handleAssignManager}>Affecter</Button>
        </DialogFooter>
    </>;

    return isDesktop ? (
        <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
            <DialogContent className="sm:max-w-sm bg-surface">
                <DialogHeader>
                    <DialogTitle className="font-serif text-lg font-bold text-brand-green">
                        {t('clubsManagement.details.assignManager')}
                    </DialogTitle>
                </DialogHeader>
                    {form}
            </DialogContent>
        </Dialog>
    ) : (
        <Drawer open={assignOpen} onOpenChange={setAssignOpen}>
            <DrawerContent className="max-h-[60vh] bg-surface">
                <DrawerHeader>
                    <DrawerTitle className="font-serif text-lg font-bold text-brand-green">
                        {t('clubsManagement.details.assignManager')}
                    </DrawerTitle>
                </DrawerHeader>
                <div className="space-y-4 px-4 pb-6">{form}</div>
            </DrawerContent>
        </Drawer>
    )
}
