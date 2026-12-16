-- Aplicar después de 006_usuario_idioma.sql. Conserva todas las preferencias existentes.
BEGIN;
ALTER TABLE public.usuarios DROP CONSTRAINT IF EXISTS usuarios_idioma_check;
ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_idioma_check CHECK (idioma IN ('es', 'en', 'pt'));
COMMIT;
