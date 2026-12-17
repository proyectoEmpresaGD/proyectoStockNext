import { ClienteModel } from '../models/Postgres/clients.js';

const CLIENT_ACCESS_OVERRIDES = { DECOANDYOU: ['430046019'] };

export function normalizeUserClientAccess(user, { clientConsultation = false } = {}) {
    const username = String(user?.username || '').trim().toUpperCase();
    if (CLIENT_ACCESS_OVERRIDES[username]) {
        return { codclien: CLIENT_ACCESS_OVERRIDES[username], codrepres: undefined };
    }
    // La consulta de Clientes concede a Ventas el mismo ámbito que a Admin.
    // La cartera de los demás módulos y las operaciones de escritura no cambian.
    if (clientConsultation && String(user?.role || '').trim().toLowerCase() === 'ventas') {
        return { codclien: undefined, codrepres: undefined };
    }
    if (!['comercial', 'ventas'].includes(String(user?.role || '').trim().toLowerCase())) {
        return { codclien: undefined, codrepres: undefined };
    }
    const codes = [user?.codrepre];
    if (Array.isArray(user?.codrepres)) codes.push(...user.codrepres);
    else if (typeof user?.codrepres === 'string') {
        codes.push(...user.codrepres.replace(/[{}"]/g, '').split(','));
    }
    return {
        codclien: undefined,
        codrepres: [...new Set(codes.map((value) => String(value ?? '').trim()).filter(Boolean))],
    };
}

// Filtra únicamente el directorio y sus sugerencias. No cambia los permisos
// originales sobre las fichas ni permite que el navegador envíe códigos ajenos.
export function resolveClientDirectoryAccess(user, portfolioView, { clientConsultation = false } = {}) {
    const access = normalizeUserClientAccess(user, { clientConsultation });
    if (portfolioView !== 'propia' || access.codclien !== undefined) return access;

    const role = String(user?.role || '').trim().toLowerCase();
    if (role !== 'comercial' && (role !== 'ventas' || clientConsultation)) return access;

    const ownRepresentative = String(user?.codrepre || '').trim();
    // Sin código propio, se devuelve una lista vacía (nunca una cartera abierta).
    return {
        ...access,
        codrepres: ownRepresentative && access.codrepres?.includes(ownRepresentative)
            ? [ownRepresentative]
            : [],
    };
}

export async function ensureClientAccess(req, res, codclien, { clientConsultation = false } = {}) {
    const access = normalizeUserClientAccess(req.user, { clientConsultation });
    const allowed = await ClienteModel.userCanAccessClient({
        targetCodclien: codclien,
        ...access,
    });
    if (!allowed) {
        res.status(403).json({
            error: 'CLIENT_NOT_IN_PORTFOLIO',
            message: 'Este cliente no pertenece a tu cartera comercial.',
        });
        return false;
    }
    return true;
}
