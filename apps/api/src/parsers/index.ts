/**
 * Módulo de parsers en el Backend (Cloudflare Workers).
 * Reutiliza exactamente el mismo motor determinístico de `@ferresur/shared`
 * para garantizar 100% de paridad entre la vista previa interactiva y el servidor.
 */
export {
  autoConfigurableParser,
  demoFerreteriaMayoristaParser,
  getParserById,
  listAvailableParsers,
  parseExcelBuffer,
} from '@ferresur/shared';
