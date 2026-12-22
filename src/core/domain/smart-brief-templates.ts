import type { MilestoneVerificationType } from '@/db/schema';
import {
  DomainRuleError,
  formatStroopsToUsdc,
  parseUsdcToStroops,
} from '@/core/domain/state-machine';

export const SMART_BRIEF_TEMPLATE_IDS = [
  'event_photography',
  'software_development',
  'technical_services',
  'audiovisual_production',
  'custom_manufacturing',
  'custom_agreement',
] as const;

export type SmartBriefTemplateId = (typeof SMART_BRIEF_TEMPLATE_IDS)[number];

interface RawSmartBriefMilestoneTemplate {
  percentage: number;
  verificationType: MilestoneVerificationType;
  dueDaysOffset: number;
  titleEs: string;
  titleEn: string;
  descriptionEs: string;
  descriptionEn: string;
}

export interface SmartBriefMilestoneTemplate
  extends RawSmartBriefMilestoneTemplate {
  percent: number;
  dueOffsetDays: number;
  title: { es: string; en: string };
  description: { es: string; en: string };
}

interface RawSmartBriefTemplateDefinition {
  id: SmartBriefTemplateId;
  priorityTier: 'core' | 'extended';
  badgeEs: string;
  badgeEn: string;
  nameEs: string;
  nameEn: string;
  shortDescEs: string;
  shortDescEn: string;
  defaultTestnetTotalUsdc: string;
  defaultRealisticTotalUsdc: string;
  defaultTitleEs: string;
  defaultTitleEn: string;
  defaultProjectNameEs: string;
  defaultProjectNameEn: string;
  defaultLocationEs: string;
  defaultLocationEn: string;
  defaultClientLabelEs: string;
  defaultClientLabelEn: string;
  defaultProviderLabelEs: string;
  defaultProviderLabelEn: string;
  defaultScopeEs: string;
  defaultScopeEn: string;
  milestones: RawSmartBriefMilestoneTemplate[];
}

export interface SmartBriefTemplateDefinition
  extends Omit<RawSmartBriefTemplateDefinition, 'milestones'> {
  name: { es: string; en: string };
  tagline: { es: string; en: string };
  recommendedTestnetBudgetUsdc: string;
  recommendedRealBudgetUsdc: string;
  defaultTitle: { es: string; en: string };
  defaultProjectName: { es: string; en: string };
  defaultLocation: { es: string; en: string };
  defaultClientLabel: { es: string; en: string };
  defaultProviderLabel: { es: string; en: string };
  defaultScope: { es: string; en: string };
  milestones: SmartBriefMilestoneTemplate[];
}

const RAW_SMART_BRIEF_TEMPLATES: readonly RawSmartBriefTemplateDefinition[] = [
  {
    id: 'event_photography',
    priorityTier: 'core',
    badgeEs: 'Fotografía de eventos',
    badgeEn: 'Event Photography',
    nameEs: 'Cobertura fotográfica de evento',
    nameEn: 'Event photography coverage',
    shortDescEs:
      'Asistencia presencial validada con PIN/QR en recinto + entrega final de galería con sello SHA-256.',
    shortDescEn:
      'On-site attendance verified via venue PIN/QR + final edited gallery sealed with SHA-256.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '300.00',
    defaultTitleEs:
      'Cobertura Fotográfica Integral — Encuentro Escénico Santiago',
    defaultTitleEn:
      'Full Event Photography Coverage — Santiago Stage Summit',
    defaultProjectNameEs: 'Encuentro Escénico Santiago',
    defaultProjectNameEn: 'Santiago Stage Summit',
    defaultLocationEs: 'Centro Cultural Matucana, Santiago',
    defaultLocationEn: 'Matucana Cultural Center, Santiago',
    defaultClientLabelEs: 'Productora Nómada Cultural',
    defaultClientLabelEn: 'Nomada Cultural Productions',
    defaultProviderLabelEs: 'Estudio Fotográfico Luz Sur',
    defaultProviderLabelEn: 'Luz Sur Photo Studio',
    defaultScopeEs:
      'Cobertura fotográfica de 5 horas (prueba de sonido, backstage, escenario principal y público). Incluye selección y edición de al menos 120 fotografías en alta resolución entregadas en galería privada dentro de 48 horas posteriores al cierre.',
    defaultScopeEn:
      '5-hour event photography coverage (soundcheck, backstage, main stage, and audience). Includes curation and high-resolution editing of at least 120 photos delivered via private gallery within 48 hours after closing.',
    milestones: [
      {
        percentage: 40,
        verificationType: 'checkin_pin_qr',
        dueDaysOffset: 2,
        titleEs: 'Hito 1 · Check-in presencial en recinto e inicio de cobertura',
        titleEn: 'Milestone 1 · On-site venue check-in & coverage kickoff',
        descriptionEs:
          'Llegada puntual al recinto validada mediante código PIN de 6 dígitos o QR del organizador.',
        descriptionEn:
          'Punctual arrival at the venue verified via the organizer 6-digit PIN or QR code.',
      },
      {
        percentage: 60,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 5,
        titleEs: 'Hito 2 · Entrega de galería fotográfica editada (120+ fotos)',
        titleEn: 'Milestone 2 · Final edited photo gallery delivery (120+ photos)',
        descriptionEs:
          'Registro del enlace de galería final en alta resolución con huella criptográfica SHA-256.',
        descriptionEn:
          'Submission of the high-resolution gallery link anchored with a verifiable SHA-256 digest.',
      },
    ],
  },
  {
    id: 'software_development',
    priorityTier: 'core',
    badgeEs: 'Desarrollo de software',
    badgeEn: 'Software Development',
    nameEs: 'Desarrollo de software por etapas',
    nameEn: 'Milestone-based software development',
    shortDescEs:
      'Prototipo inicial, implementación funcional en entorno de pruebas y entrega final de repositorio.',
    shortDescEn:
      'Interactive prototype, staging implementation, and final repository handover & sign-off.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '600.00',
    defaultTitleEs:
      'Desarrollo de Portal Web de Reservas y Panel Administrativo',
    defaultTitleEn:
      'Booking Web Portal & Admin Dashboard Development',
    defaultProjectNameEs: 'Portal de Reservas v1.0',
    defaultProjectNameEn: 'Booking Portal v1.0',
    defaultLocationEs: 'Remoto / Entorno Cloud Staging',
    defaultLocationEn: 'Remote / Cloud Staging Environment',
    defaultClientLabelEs: 'Clínica Dental Alameda',
    defaultClientLabelEn: 'Alameda Dental Clinic',
    defaultProviderLabelEs: 'Andes Software Studio',
    defaultProviderLabelEn: 'Andes Software Studio',
    defaultScopeEs:
      'Diseño e implementación de aplicación web responsive con agenda de reservas, notificaciones por correo y panel administrativo. Incluye repositorio Git documentado, pruebas automatizadas y despliegue en producción.',
    defaultScopeEn:
      'Design and implementation of a responsive booking web app with email notifications and admin dashboard. Includes documented Git repository, automated tests, and production deployment.',
    milestones: [
      {
        percentage: 30,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 5,
        titleEs: 'Hito 1 · Prototipo navegable y especificación técnica',
        titleEn: 'Milestone 1 · Interactive prototype & technical architecture',
        descriptionEs:
          'Entrega de prototipo UI navegable y definición de modelo de datos sellada con SHA-256.',
        descriptionEn:
          'Delivery of interactive UI prototype and data schema specification sealed with SHA-256.',
      },
      {
        percentage: 40,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 14,
        titleEs: 'Hito 2 · Implementación funcional en entorno Staging',
        titleEn: 'Milestone 2 · Core implementation deployed to Staging',
        descriptionEs:
          'Flujo completo de reservas y panel operativo desplegado en URL de pruebas verificable.',
        descriptionEn:
          'End-to-end booking flow and admin panel deployed to a verifiable staging URL.',
      },
      {
        percentage: 30,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 21,
        titleEs: 'Hito 3 · Entrega de repositorio final, pruebas y paso a producción',
        titleEn: 'Milestone 3 · Final repository handover, QA & production release',
        descriptionEs:
          'Transferencia de código fuente, documentación operativa y conformidad final del cliente.',
        descriptionEn:
          'Source code handover, operational documentation, and final client acceptance.',
      },
    ],
  },
  {
    id: 'technical_services',
    priorityTier: 'core',
    badgeEs: 'Servicios técnicos',
    badgeEn: 'Technical Services',
    nameEs: 'Servicios técnicos y domiciliarios',
    nameEn: 'Technical & on-site home services',
    shortDescEs:
      'Visita técnica con PIN/QR en domicilio, ejecución de obra o reparación y recepción conforme.',
    shortDescEn:
      'On-site technical visit via PIN/QR, repair or installation work, and final client sign-off.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '240.00',
    defaultTitleEs:
      'Instalación y Mantención de Climatización — Oficina Providencia',
    defaultTitleEn:
      'HVAC Installation & Maintenance — Providencia Office',
    defaultProjectNameEs: 'Climatización Oficina 402',
    defaultProjectNameEn: 'Office 402 HVAC Upgrade',
    defaultLocationEs: 'Av. Providencia 1650, Santiago',
    defaultLocationEn: '1650 Providencia Ave, Santiago',
    defaultClientLabelEs: 'Arquitectura & Diseño Sur SpA',
    defaultClientLabelEn: 'South Architecture & Design Ltd.',
    defaultProviderLabelEs: 'ClimaTécnica Certificada',
    defaultProviderLabelEn: 'Certified ClimaTech Services',
    defaultScopeEs:
      'Visita de diagnóstico técnico, instalación de dos equipos inverter 18.000 BTU, pruebas de presión/vacío, canalización eléctrica certificada y entrega de informe fotográfico de funcionamiento.',
    defaultScopeEn:
      'Technical diagnostic visit, installation of two 18,000 BTU inverter units, vacuum/pressure testing, certified wiring, and operational photo report.',
    milestones: [
      {
        percentage: 25,
        verificationType: 'checkin_pin_qr',
        dueDaysOffset: 2,
        titleEs: 'Hito 1 · Visita técnica presencial y validación de materiales',
        titleEn: 'Milestone 1 · On-site technical visit & materials check-in',
        descriptionEs:
          'Ingreso verificado en domicilio/oficina mediante PIN o QR del cliente e inspección inicial.',
        descriptionEn:
          'On-site arrival verified via client PIN or QR and initial installation inspection.',
      },
      {
        percentage: 50,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 4,
        titleEs: 'Hito 2 · Montaje e instalación completa de equipos',
        titleEn: 'Milestone 2 · Full equipment mounting & electrical installation',
        descriptionEs:
          'Registro de avance físico, conexiones terminadas y pruebas de vacío selladas con SHA-256.',
        descriptionEn:
          'Physical installation progress, completed wiring, and vacuum test report sealed with SHA-256.',
      },
      {
        percentage: 25,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 5,
        titleEs: 'Hito 3 · Puesta en marcha, evidencia operativa y recepción conforme',
        titleEn: 'Milestone 3 · Commissioning, operational proof & client sign-off',
        descriptionEs:
          'Entrega de acta de garantía y registro de equipos operando a temperatura objetivo.',
        descriptionEn:
          'Warranty certificate handover and operational evidence at target temperature.',
      },
    ],
  },
  {
    id: 'audiovisual_production',
    priorityTier: 'extended',
    badgeEs: 'Producción audiovisual',
    badgeEn: 'Audiovisual Production',
    nameEs: 'Producción de video y contenido audiovisual',
    nameEn: 'Video & audiovisual production',
    shortDescEs:
      'Jornada de rodaje presencial con PIN/QR, primer corte de edición y entrega de máster final.',
    shortDescEn:
      'On-location filming check-in via PIN/QR, rough cut review, and final master delivery.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '500.00',
    defaultTitleEs: 'Producción de Pieza Documental y Cápsulas para Redes',
    defaultTitleEn: 'Brand Documentary & Social Media Reels Production',
    defaultProjectNameEs: 'Campaña Lanzamiento Temporada',
    defaultProjectNameEn: 'Season Launch Video Campaign',
    defaultLocationEs: 'Locación Valle de Casablanca',
    defaultLocationEn: 'Casablanca Valley Location',
    defaultClientLabelEs: 'Viña Orgánica del Valle',
    defaultClientLabelEn: 'Valley Organic Vineyards',
    defaultProviderLabelEs: 'Colectivo Audiovisual Frame',
    defaultProviderLabelEn: 'Frame Audiovisual Collective',
    defaultScopeEs:
      'Jornada completa de grabación en locación (cámara 4K, audio directo e iluminación), montaje de pieza principal de 3 minutos + 3 cápsulas verticales con corrección de color y mezcla sonora.',
    defaultScopeEn:
      'Full-day 4K location shoot (direct audio and lighting), editing of a 3-minute hero film + 3 vertical reels with color grading and audio mix.',
    milestones: [
      {
        percentage: 35,
        verificationType: 'checkin_pin_qr',
        dueDaysOffset: 3,
        titleEs: 'Hito 1 · Rodaje en locación (Check-in PIN/QR)',
        titleEn: 'Milestone 1 · On-location filming day (PIN/QR check-in)',
        descriptionEs: 'Confirmación presencial de equipo de rodaje en locación.',
        descriptionEn: 'On-location crew arrival confirmed via PIN/QR.',
      },
      {
        percentage: 35,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 10,
        titleEs: 'Hito 2 · Entrega de primer corte de edición para revisión',
        titleEn: 'Milestone 2 · Rough cut delivery for review',
        descriptionEs: 'Enlace privado de revisión con huella SHA-256.',
        descriptionEn: 'Private review screening link anchored with SHA-256.',
      },
      {
        percentage: 30,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 15,
        titleEs: 'Hito 3 · Entrega de máster 4K final y adaptaciones',
        titleEn: 'Milestone 3 · Final 4K master & vertical adaptations',
        descriptionEs: 'Archivos finales masterizados con sello SHA-256.',
        descriptionEn: 'Final mastered deliverables sealed with SHA-256.',
      },
    ],
  },
  {
    id: 'custom_manufacturing',
    priorityTier: 'extended',
    badgeEs: 'Fabricación a medida',
    badgeEn: 'Custom Manufacturing',
    nameEs: 'Fabricación personalizada y mobiliario',
    nameEn: 'Custom manufacturing & bespoke goods',
    shortDescEs:
      'Inicio de fabricación y materiales, terminación en taller y entrega con recepción conforme.',
    shortDescEn:
      'Materials & fabrication start, workshop completion proof, and delivery sign-off.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '450.00',
    defaultTitleEs: 'Fabricación de Mobiliario a Medida en Madera Nativa',
    defaultTitleEn: 'Bespoke Native Wood Furniture Fabrication',
    defaultProjectNameEs: 'Mesa de Directorio y Estantería',
    defaultProjectNameEn: 'Boardroom Table & Shelving Set',
    defaultLocationEs: 'Taller Barrio Italia → Despacho Las Condes',
    defaultLocationEn: 'Barrio Italia Workshop → Client Delivery',
    defaultClientLabelEs: 'Estudio Jurídico Norte',
    defaultClientLabelEn: 'North Legal Partners',
    defaultProviderLabelEs: 'Maestranza & Maderas Vivas',
    defaultProviderLabelEn: 'Living Woods Craft Workshop',
    defaultScopeEs:
      'Fabricación según planos aprobados de mesa de reuniones en lenga certificada (280x110 cm) y estantería modular con acabado al aceite natural e instalación en destino.',
    defaultScopeEn:
      'Fabrication per approved blueprints of a certified lenga wood meeting table (280x110 cm) and modular shelving with natural oil finish and on-site assembly.',
    milestones: [
      {
        percentage: 40,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 4,
        titleEs: 'Hito 1 · Adquisición de materiales y corte estructural en taller',
        titleEn: 'Milestone 1 · Materials procurement & structural workshop cutting',
        descriptionEs: 'Registro fotográfico de madera seleccionada y dimensionada con sello SHA-256.',
        descriptionEn: 'Photo evidence of selected and cut timber sealed with SHA-256.',
      },
      {
        percentage: 35,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 12,
        titleEs: 'Hito 2 · Piezas ensambladas y terminadas en taller antes de despacho',
        titleEn: 'Milestone 2 · Assembled & finished pieces in workshop pre-shipping',
        descriptionEs: 'Inspección visual de mobiliario terminado previo al traslado.',
        descriptionEn: 'Visual inspection evidence of finished furniture prior to shipping.',
      },
      {
        percentage: 25,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 16,
        titleEs: 'Hito 3 · Entrega, instalación en destino y recepción conforme',
        titleEn: 'Milestone 3 · Delivery, on-site assembly & final acceptance',
        descriptionEs: 'Acta de recepción conforme en ubicación del cliente.',
        descriptionEn: 'Final delivery and assembly sign-off at client premises.',
      },
    ],
  },
  {
    id: 'custom_agreement',
    priorityTier: 'extended',
    badgeEs: 'Acuerdo libre',
    badgeEn: 'Custom Agreement',
    nameEs: 'Acuerdo personalizado (2 a 5 hitos)',
    nameEn: 'Custom milestone agreement (2 to 5 milestones)',
    shortDescEs:
      'Configura libremente entre 2 y 5 hitos, porcentajes, fechas y método de evidencia sobre el mismo motor.',
    shortDescEn:
      'Freely configure 2 to 5 milestones, percentages, dates, and verification methods on the same engine.',
    defaultTestnetTotalUsdc: '1.00',
    defaultRealisticTotalUsdc: '200.00',
    defaultTitleEs: 'Acuerdo Profesional de Servicios por Hitos',
    defaultTitleEn: 'Milestone-Protected Professional Service Agreement',
    defaultProjectNameEs: 'Proyecto Profesional',
    defaultProjectNameEn: 'Professional Service Project',
    defaultLocationEs: 'Remoto / Presencial',
    defaultLocationEn: 'Remote / On-site',
    defaultClientLabelEs: 'Organización Contratante',
    defaultClientLabelEn: 'Contracting Organization',
    defaultProviderLabelEs: 'Profesional / Proveedor',
    defaultProviderLabelEn: 'Service Provider',
    defaultScopeEs:
      'Prestación de servicios profesionales conforme a entregables verificables acordados por etapas entre contratante y prestador.',
    defaultScopeEn:
      'Delivery of professional services structured into verifiable milestone deliverables agreed between client and provider.',
    milestones: [
      {
        percentage: 50,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 7,
        titleEs: 'Hito 1 · Primer avance o entregable verificable',
        titleEn: 'Milestone 1 · First verifiable deliverable',
        descriptionEs: 'Registro de evidencia del primer entregable pactado.',
        descriptionEn: 'Verifiable evidence submission for the first deliverable.',
      },
      {
        percentage: 50,
        verificationType: 'deliverable_evidence',
        dueDaysOffset: 14,
        titleEs: 'Hito 2 · Entrega final y cierre conforme',
        titleEn: 'Milestone 2 · Final delivery & sign-off',
        descriptionEs: 'Registro de entrega final con huella SHA-256.',
        descriptionEn: 'Final deliverable submission anchored with SHA-256.',
      },
    ],
  },
];

export const SMART_BRIEF_TEMPLATES: readonly SmartBriefTemplateDefinition[] =
  RAW_SMART_BRIEF_TEMPLATES.map((tpl) => ({
    ...tpl,
    name: { es: tpl.badgeEs, en: tpl.badgeEn },
    tagline: { es: tpl.shortDescEs, en: tpl.shortDescEn },
    recommendedTestnetBudgetUsdc: tpl.defaultTestnetTotalUsdc,
    recommendedRealBudgetUsdc: tpl.defaultRealisticTotalUsdc,
    defaultTitle: { es: tpl.defaultTitleEs, en: tpl.defaultTitleEn },
    defaultProjectName: {
      es: tpl.defaultProjectNameEs,
      en: tpl.defaultProjectNameEn,
    },
    defaultLocation: { es: tpl.defaultLocationEs, en: tpl.defaultLocationEn },
    defaultClientLabel: {
      es: tpl.defaultClientLabelEs,
      en: tpl.defaultClientLabelEn,
    },
    defaultProviderLabel: {
      es: tpl.defaultProviderLabelEs,
      en: tpl.defaultProviderLabelEn,
    },
    defaultScope: { es: tpl.defaultScopeEs, en: tpl.defaultScopeEn },
    milestones: tpl.milestones.map((m) => ({
      ...m,
      percent: m.percentage,
      dueOffsetDays: m.dueDaysOffset,
      title: { es: m.titleEs, en: m.titleEn },
      description: { es: m.descriptionEs, en: m.descriptionEn },
    })),
  }));

export function getSmartBriefTemplateById(
  id?: string | null
): SmartBriefTemplateDefinition {
  return (
    SMART_BRIEF_TEMPLATES.find((t) => t.id === id) || SMART_BRIEF_TEMPLATES[0]
  );
}

export const getSmartBriefTemplate = getSmartBriefTemplateById;

export function formatIsoDatePlusDays(daysOffset: number): string {
  const d = new Date(Date.now() + daysOffset * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Distributes `totalAmountUsdc` across `percentages` (which must sum to 100) so the
 * formatted milestone USDC amounts sum to the EXACT `totalAmountUsdc` down to the last stroop.
 */
export function computeConsistentMilestoneAmounts(
  totalAmountUsdc: string | number,
  percentages: number[]
): string[] {
  if (percentages.length < 2 || percentages.length > 5) {
    throw new DomainRuleError(
      'INVALID_MILESTONE_COUNT',
      'Un acuerdo en TRAMA debe tener entre 2 y 5 hitos verificables.',
      400
    );
  }
  const pctSum = percentages.reduce((acc, p) => acc + p, 0);
  if (Math.abs(pctSum - 100) > 0.01 || percentages.some((p) => p <= 0)) {
    throw new DomainRuleError(
      'INVALID_MILESTONE_PERCENTAGES',
      'Los porcentajes de los hitos deben ser mayores que 0% y sumar exactamente 100%.',
      400
    );
  }

  const totalStroops = parseUsdcToStroops(totalAmountUsdc);
  const amounts: bigint[] = [];
  let allocated = 0n;

  for (let i = 0; i < percentages.length; i++) {
    if (i === percentages.length - 1) {
      const rem = totalStroops - allocated;
      if (rem <= 0n) {
        throw new DomainRuleError(
          'MILESTONE_AMOUNT_TOO_SMALL',
          'Cada hito debe tener un monto positivo en USDC.',
          400
        );
      }
      amounts.push(rem);
    } else {
      // Round to cents (100,000 stroops = 0.01 USDC) when total allows clean 2-decimal cents
      const rawCents = Math.max(
        1,
        Math.round((Number(totalStroops) / 100_000) * (percentages[i] / 100))
      );
      const itemStroops = BigInt(rawCents) * 100_000n;
      amounts.push(itemStroops);
      allocated += itemStroops;
    }
  }

  return amounts.map((st) => formatStroopsToUsdc(st));
}
