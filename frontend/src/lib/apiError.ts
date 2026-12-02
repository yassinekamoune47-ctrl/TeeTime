import axios from 'axios';

const technicalText = /SQLSTATE|\b(?:insert\s+into|select\s+.+\s+from|update\s+.+\s+set|delete\s+from)\b|stack trace|(?:PDO|Query|Runtime|Symfony|Illuminate)[\\\w]*Exception|(?:[A-Z]:[\\/]|\/(?:var|home|app|srv|vendor|storage|etc|tmp|Users)\/)|\bBearer\s+|(?:password|token|secret|authorization|cookie|APP_DEBUG)\s*[:=]|[\w-]+\.[\w-]+\.[\w-]{20,}/i;

function publicText(value: unknown): value is string {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= 320
        && !technicalText.test(value) && ![...value].some(character => character.charCodeAt(0) < 32);
}

export class UserFacingError extends Error {}

export function getApiErrorMessage(err: unknown, fallback = 'Une erreur est survenue. Veuillez réessayer.'): string {
    if (axios.isAxiosError(err)) {
        const response = err.response;
        if (!response) return fallback;
        const data = response.data;
        if (response.status >= 500) {
            const reference: unknown = data?.reference;
            return data?.publicError === true && typeof reference === 'string' &&
                /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(reference)
                ? `${fallback} Référence : ${reference}.`
                : fallback;
        }
        if (response.status === 419) return 'Votre session a expiré. Veuillez vous reconnecter.';
        if (response.status === 429) return 'Trop de tentatives. Veuillez patienter avant de réessayer.';
        if (data?.publicError === true && publicText(data.message)) return data.message;
        if (response.status === 401) return 'Veuillez vous reconnecter.';
        if (response.status === 403) return 'Vous n’avez pas accès à cette action.';
        if (response.status === 404) return 'La ressource demandée est introuvable.';
    }
    return err instanceof UserFacingError && publicText(err.message) ? err.message : fallback;
}

export function getValidationFieldError(err: unknown, field: string): string | undefined {
    if (!axios.isAxiosError(err) || err.response?.status !== 422 || err.response.data?.publicError !== true) return undefined;
    const messages: unknown = err.response.data.errors?.[field];
    return Array.isArray(messages) ? messages.find(publicText) : undefined;
}
