// The current StockReact UI makes warehouse and purchasing read-only.
export function requireReservationWrite(req, res, next) {
    const role = String(req.user?.role || '').trim().toLowerCase();
    if (!role || ['almacen', 'compras'].includes(role)) return res.status(403).json({message:'Tu perfil solo puede consultar reservas.'});
    return next();
}
