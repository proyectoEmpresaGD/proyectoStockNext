const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

const getAuthHeaders = (token) => ({
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
});

const handleResponse = async (response) => {
    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(data?.error || data?.message || 'Error en la petición de reservas.');
    }

    return data;
};

export const reservasClient = {
    async getReservas({ token, signal }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas`, {
            signal,
            cache: 'no-store',
            headers: getAuthHeaders(token),
        });

        return handleResponse(response);
    },

    async createReserva({ token, reserva }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas`, {
            method: 'POST',
            headers: getAuthHeaders(token),
            body: JSON.stringify(reserva),
        });

        return handleResponse(response);
    },

    async updateReserva({ token, idreserva, reserva }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas/${idreserva}`, {
            method: 'PATCH',
            headers: getAuthHeaders(token),
            body: JSON.stringify(reserva),
        });

        return handleResponse(response);
    },

    async deleteReserva({ token, idreserva, version }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas/${idreserva}`, {
            method: 'DELETE',
            headers: getAuthHeaders(token),
            body: JSON.stringify({ version }),
        });

        return handleResponse(response);
    },

    async getReservasProducto({ token, codprodu }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas/producto/${codprodu}`, {
            headers: getAuthHeaders(token),
        });

        return handleResponse(response);
    },

    async getLotesDisponibles({ token, codprodu, excludeId, signal }) {
        const response = await fetch(`${API_BASE_URL}/api/reservas/lotes/${encodeURIComponent(codprodu)}${excludeId ? `?excludeId=${encodeURIComponent(excludeId)}` : ''}`, {
            signal,
            cache: 'no-store',
            headers: getAuthHeaders(token),
        });

        return handleResponse(response);
    },

    getReservasActivasNuevas: async ({ token, afterId, signal }) => {
        const response = await fetch(
            `${API_BASE_URL}/api/reservas/activas/nuevas?afterId=${afterId}`,
            {
                signal,
                headers: {
                    Authorization: `Bearer ${token}`,
                },
            }
        );

        if (!response.ok) {
            throw new Error('No se pudieron cargar las reservas nuevas.');
        }

        return response.json();
    },
};