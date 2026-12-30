/**
 * The words of the film, in order. The picture for each scene lives at the
 * same position in src/film/set/shots.ts, and the plates in src/film/load.ts.
 */
export type SceneCopy = {
  /** Address of the scene: dominio.com/#disciplina */
  id: string;
  /** Short name for the navigation. */
  name: string;
  /** \n marks a line break. */
  title: string;
  text?: string;
};

export const SCENES = [
  {
    id: "inicio",
    name: "Inicio",
    title: "Todos empezamos\ncon la barra vacía.",
    text: "Gimnasio en Santo Domingo. Baja para cargar la barra.",
  },
  {
    id: "gimnasio",
    name: "El gimnasio",
    title: "Aquí se viene\na entrenar.",
    text: "Barras, discos, mancuernas, poleas y prensa de piernas. Todo lo que necesitas y nada que te distraiga.",
  },
  {
    id: "entrenamiento",
    name: "Entrenamiento personalizado",
    title: "No entrenas\nsolo.",
    text: "Entrenamiento personalizado: un coach arma tu plan, corrige tu técnica y sube el peso contigo.",
  },
  {
    id: "disciplina",
    name: "Disciplina",
    title: "La motivación\nte trae.\nLa disciplina\nte hace volver.",
    text: "La barra pesa lo mismo todos los días. El que cambia eres tú.",
  },
  {
    id: "comunidad",
    name: "Comunidad",
    title: "El de al lado\ntambién empezó\nde cero.",
    text: "Mira cómo entrena la gente de DIPE.",
  },
  {
    id: "nutricion",
    name: "Nutrición y suplementos",
    title: "Los discos\npequeños\ntambién\ncuentan.",
    text: "Lo que comes suma igual que lo que levantas. Te asesoramos en nutrición y suplementos según tu meta.",
  },
  {
    id: "precios",
    name: "Precios",
    title: "Pesa la barra,\nno el precio.",
  },
  {
    id: "visitanos",
    name: "Horario y ubicación",
    title: "Abrimos antes\nque el sol.",
  },
  {
    id: "empieza",
    name: "Empieza",
    title: "Solo faltas tú.",
    text: "La barra está cargada. Escríbenos y te decimos cómo empezar.",
  },
] as const satisfies readonly SceneCopy[];

/** What WhatsApp opens with, ready to send. */
export const WHATSAPP = {
  start: "Hola, vi la página de DIPE y quiero empezar a entrenar.",
  prices: "Hola, vi los precios en la página de DIPE y tengo una pregunta.",
};
