export const rejectSalesClientWrites = (req, res, next) => {
    if (String(req.user?.role || '').trim().toLowerCase() === 'ventas') {
        return res.status(403).json({ message: 'Ventas tiene acceso de consulta a Clientes.' });
    }
    return next();
};
