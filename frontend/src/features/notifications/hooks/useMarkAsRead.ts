import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { InfiniteData } from '@tanstack/react-query';
import type { Notification } from '@/features/notifications/types.ts';
import {notificationsApi} from "@/api/endpoints/notification.api.ts";

export function useMarkAsRead() {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => notificationsApi.markAsRead(id),
        onMutate: async (id) => {
            await queryClient.cancelQueries({ queryKey: ['notifications'] });

            let wasUnread = false;
            queryClient.setQueryData<InfiniteData<Notification[]>>(['notifications'], (old) => {
                if (!old) return old;
                return {
                    ...old,
                    pages: old.pages.map((page) =>
                        page.map((n) => {
                            if (n.id !== id || n.isRead) return n;
                            wasUnread = true;
                            return { ...n, isRead: true };
                        })
                    ),
                };
            });
            if (wasUnread) {
                queryClient.setQueryData<number>(['notifications', 'unread-count'], (old) =>
                    old === undefined ? undefined : Math.max(0, old - 1)
                );
            }
        },
        onSettled: () => {
            return queryClient.invalidateQueries({ queryKey: ['notifications'] });
        },
    });
}
