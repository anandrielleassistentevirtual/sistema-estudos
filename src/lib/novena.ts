import { supabase } from "@/lib/supabase/client";
import { dayKey } from "@/lib/dates";

/**
 * Novena de Nossa Senhora Desatadora dos Nós.
 * Esquema de cada dia: 1. Ato de Contrição · 2. Terço (as três primeiras dezenas) · 3. Meditação do dia ·
 * 4. Conclusão do terço (as duas dezenas finais) · 5. Oração a Nossa Senhora Desatadora dos Nós.
 * As meditações e a oração final são o texto que o Roberth mandou; o terço segue a forma de costume.
 */

export const SINAL_DA_CRUZ =
  "Pelo sinal da Santa Cruz, livrai-nos, Deus, Nosso Senhor, dos nossos inimigos. Em nome do Pai, e do Filho, e do Espírito Santo. Amém.";

export const ATO_DE_CONTRICAO_NOVENA =
  "Senhor meu Jesus Cristo, Deus e homem verdadeiro, Criador e Redentor meu, por serdes vós quem sois, sumamente bom e digno de ser amado sobre todas as coisas, e porque vos amo e estimo, pesa-me, Senhor, de todo o meu coração de vos ter ofendido; pesa-me também de ter perdido o céu e merecido o inferno; e proponho firmemente, ajudado com os auxílios de vossa divina graça, emendar-me e nunca mais vos tornar a ofender. Espero alcançar o perdão de minhas culpas pela vossa infinita misericórdia. Amém.";

export const CREIO =
  "Creio em Deus Pai todo-poderoso, Criador do céu e da terra; e em Jesus Cristo, seu único Filho, Nosso Senhor, que foi concebido pelo poder do Espírito Santo; nasceu da Virgem Maria; padeceu sob Pôncio Pilatos, foi crucificado, morto e sepultado; desceu à mansão dos mortos; ressuscitou ao terceiro dia; subiu aos céus; está sentado à direita de Deus Pai todo-poderoso, donde há de vir a julgar os vivos e os mortos. Creio no Espírito Santo, na santa Igreja Católica, na comunhão dos santos, na remissão dos pecados, na ressurreição da carne, na vida eterna. Amém.";

export const PAI_NOSSO =
  "Pai nosso, que estais nos céus, santificado seja o vosso nome; venha a nós o vosso reino; seja feita a vossa vontade, assim na terra como no céu. O pão nosso de cada dia nos dai hoje; perdoai-nos as nossas ofensas, assim como nós perdoamos a quem nos tem ofendido; e não nos deixeis cair em tentação, mas livrai-nos do mal. Amém.";

export const AVE_MARIA =
  "Ave, Maria, cheia de graça, o Senhor é convosco; bendita sois vós entre as mulheres, e bendito é o fruto do vosso ventre, Jesus. Santa Maria, Mãe de Deus, rogai por nós, pecadores, agora e na hora de nossa morte. Amém.";

export const GLORIA = "Glória ao Pai, e ao Filho, e ao Espírito Santo. Como era no princípio, agora e sempre. Amém.";

export const O_MEU_JESUS =
  "Ó meu Jesus, perdoai-nos, livrai-nos do fogo do inferno; levai as almas todas para o céu e socorrei principalmente as que mais precisarem.";

export const SALVE_RAINHA =
  "Salve, Rainha, Mãe de misericórdia, vida, doçura e esperança nossa, salve! A vós bradamos, os degredados filhos de Eva; a vós suspiramos, gemendo e chorando neste vale de lágrimas. Eia, pois, advogada nossa, esses vossos olhos misericordiosos a nós volvei; e, depois deste desterro, mostrai-nos Jesus, bendito fruto do vosso ventre, ó clemente, ó piedosa, ó doce sempre Virgem Maria.";
export const SALVE_RAINHA_VERSO: [string, string] = ["Rogai por nós, santa Mãe de Deus.", "Para que sejamos dignos das promessas de Cristo. Amém."];

export const ORACAO_DESATADORA =
  "Santa Maria, cheia de Graça, SIM permanente à vontade de Deus, sois a nova Eva a quem o maligno jamais conseguiu envolver nas confusões, enredos e mentiras que constantemente trama para nos perder. Santa Maria, Mãe de Deus e nossa Mãe! Ao vosso cuidado confio este emaranhado de nós que, por falta de vigilância, o inimigo foi tecendo na minha vida. Com o vosso coração materno e os vossos dedos de Luz, desatai os nós que me entorpecem e são obstáculo à minha santificação. Livrai-me de todo o mal, Nossa Senhora Desatadora dos Nós! Desatai, um a um, os nós que estorvam a minha comunhão com Deus, para que, liberto de empecilhos, O louve, só n'Ele ponha a minha confiança e O sirva sempre nos irmãos. Amem.";

/* ── Mistérios ─────────────────────────────────────────────────────────────────────────────────────────── */

export type Misterios = "gozosos" | "dolorosos" | "gloriosos" | "luminosos";

export const MISTERIOS: Record<Misterios, { nome: string; dias: string; itens: string[] }> = {
  gozosos: {
    nome: "Mistérios Gozosos", dias: "segundas-feiras e sábados",
    itens: [
      "No primeiro mistério contemplamos a anunciação do anjo Gabriel à Maria.",
      "No segundo mistério contemplamos a visitação de Nossa Senhora à sua prima Santa Isabel.",
      "No terceiro mistério contemplamos o nascimento do Menino Jesus em Belém.",
      "No quarto mistério contemplamos a apresentação de Jesus no Templo e a purificação de Nossa Senhora.",
      "No quinto mistério contemplamos a perda e o encontro do Menino Jesus no Templo.",
    ],
  },
  dolorosos: {
    nome: "Mistérios Dolorosos", dias: "terças e sextas-feiras",
    itens: [
      "No primeiro mistério contemplamos a agonia de Jesus quando suou sangue no horto.",
      "No segundo mistério contemplamos a flagelação de Cristo atado à coluna.",
      "No terceiro mistério contemplamos a coroação de espinhos de Nosso Senhor.",
      "No quarto mistério contemplamos Jesus carregando a Cruz para o Calvário.",
      "No quinto mistério contemplamos a crucifixão e morte de Nosso Senhor Jesus Cristo.",
    ],
  },
  gloriosos: {
    nome: "Mistérios Gloriosos", dias: "quartas-feiras e domingos",
    itens: [
      "No primeiro mistério contemplamos a ressurreição de Cristo Nosso Senhor.",
      "No segundo mistério contemplamos a ascensão de Nosso Senhor ao Céu.",
      "No terceiro mistério contemplamos a vinda do Espírito Santo sobre Maria e os apóstolos no Cenáculo em Jerusalém.",
      "No quarto mistério contemplamos a assunção de Nossa Senhora aos céus.",
      "No quinto mistério contemplamos a coroação de Nossa Senhora no céu como Rainha de todos os anjos e santos.",
    ],
  },
  luminosos: {
    nome: "Mistérios Luminosos", dias: "quintas-feiras",
    itens: [
      "No primeiro mistério contemplamos Jesus que, ao ser batizado no rio Jordão, o céu se abre e o Pai o proclama Filho bem-amado.",
      "No segundo mistério contemplamos o primeiro milagre de Jesus nas bodas de Caná, transformando a água em vinho.",
      "No terceiro mistério contemplamos Jesus pregando seus ensinamentos e anunciando o Reino de Deus.",
      "No quarto mistério contemplamos a transfiguração do Senhor e os apóstolos que ouvem a voz do Pai: “Este é meu Filho amado”.",
      "No quinto mistério contemplamos Jesus que se oferece ao Eterno Pai por nós, doando-nos seu Corpo e Sangue com a instituição da Eucaristia.",
    ],
  },
};

/** Os mistérios do dia da semana (0 = domingo). */
export function misteriosDoDia(d = new Date()): Misterios {
  return (["gloriosos", "gozosos", "dolorosos", "gloriosos", "luminosos", "dolorosos", "gozosos"] as const)[d.getDay()];
}

/* ── Meditações ────────────────────────────────────────────────────────────────────────────────────────── */

export interface Meditacao { texto: string; invocacao: string; fecho: string; nota?: string }

export const MEDITACOES: Meditacao[] = [
  {
    texto: "Santa Mãe querida, Maria santíssima, sempre pronta para desfazer os nós que sufocam os vossos filhos, estendei as vossas mãos de misericórdia para mim. Entrego-Vos hoje os nós do medo e da tristeza* e todas as nefastas consequências que provocam na minha vida. Dou-Vos estes nós que tanto me atormentam, condicionam a minha alegria e me impede de viver mais unido a Vós e ao vosso Filho Jesus, meu Salvador. Recorro a Vós, Maria Desatadora de Nós, pois confio e sei que nunca abandonareis este vosso filho pecador que Vos pede auxílio. Vós podeis desembaraçar estes nós porque sois minha Mãe e tudo Vos é concedido por Jesus. Creio que o fareis porque me amais com um amor eterno. Obrigado, Mãe querida!",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "A graça que se pretende alcançar, há de ser obtida por intercessão de Maria.",
    nota: "*Estes nós, são apenas indicativos; fazem parte da novena da autoria do Padre Anderson Ricardo, numa edição recente da Lucerna em parceria com a Ajuda à Igreja que sofre, cuja 1ª edição, publicada na Argentina em 15 de agosto de 1999, mereceu uma Apresentação do Cardeal Jorge Bergoglio, o atual Papa Francisco. O fiel que faz a novena saberá quais são os nós que o atormentam e quer colocar nas mãos de Maria…",
  },
  {
    texto: "Maria, Mãe amada, dispensadora de todas as graças! Preciso do vosso auxílio, por isso, para Vós volto hoje o meu coração. A aflição e a insegurança que têm origem na minha falta de confiança no Pai do Céu, tiram-me a paz e fazem-me andar impaciente, o que se reflete nas minhas relações com os outros e, sobretudo, na minha família. Sentimentos de inveja, rancor e orgulho têm-me feito desperdiçar muitas graças que tendes para me dar. Recorro a Vós, Maria Desatadora dos Nós, para que intercedais por mim junto de vosso Filho Jesus, a fim de alcançar um coração puro, despojado, humilde e confiante. Viverei o dia de hoje praticando essas virtudes, como oblação do meu amor por Vós, Mãe Santíssima. Coloco nas vossas mãos este nó da falta de confiança em Deus, que me leva a procurar segurança nas minhas próprias capacidades e nas coisas que o mundo me oferece.",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Maria sempre atenta aos desígnios que Deus tem para mim, ensinai-me a pôr n'Ele a minha confiança.",
  },
  {
    texto: "Mãe Medianeira, Rainha do Céu, em cujas mãos se encontram as riquezas do Rei de todo o universo, voltai para mim, hoje, os vossos olhos cheios de misericórdia. Confio-Vos este nó da minha vida, o rancor, e, com ele, todo o ressentimento que ele em mim gera. Peço a Deus nosso Senhor e a Vós perdão pelo meu pecado. Ajudai-me agora a perdoar a todas as pessoas que, conscientemente ou inconscientemente, contribuíram para que esse nó aparecesse na minha vida. Concedei-me também a graça de perdoar a mim mesmo a falta de cuidado que criou as condições para que esse nó se formasse. Diante de Vós, Mãe querida, e em nome de vosso Filho Jesus, meu Salvador, a quem tanto tenho ofendido e que tantas vezes me concedeu o perdão das minhas ofensas, peço a graça de perdoar como fui perdoado, aos outros e a mim próprio, hoje e para sempre. Obrigado, Maria Desatadora dos Nós, por terdes desatado o nó do rancor em meu coração.",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Tu, que desejas alcançar graças, pede a intercessão de Maria.",
  },
  {
    texto: "Santa Mãe querida, cheia de ternura para com todos os que Vos procuram, tende piedade de mim. Confio-Vos este nó da tibieza que rouba a paz do meu coração, paralisa a minha alma e me impede de caminhar até ao meu Senhor, a fim de O servir como Ele merece ser servido. Desfazei este nó da minha vida, Mãe, e pedi a Jesus que cure a tibieza da minha fé, tão raquítica que se deixa abater pelas pedras do caminho. Caminhai comigo, Mãe querida, e ensinai-me a ver essas pedras, não como obstáculos, mas como instrumentos para a minha santificação. Que eu deixe de julgar os irmãos, tentando arranjar desculpas para não fazer aquilo que por tibieza, respeitos humanos, vergonha, deveria fazer. Aprenda eu a dar graças sem cessar e a sorrir confiante por Vos ter a meu lado.",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Maria é o Sol. Junto a Ela sentimo-nos protegidos.",
  },
  {
    texto: "Nossa Senhora Desatadora dos Nós, sempre atenta e compassiva, venho até Vós para de novo colocar nas vossas mãos este nó tão difícil de desatar e para Vos pedir a graça da sabedoria divina para agir sob a luz do Espírito Santo neste emaranhado de problemas. É o nó da falta de paciência, para outros e até para mim próprio. A Vós, ninguém viu zangada. Bem pelo contrário: tão repassadas de doçura eram as vossas palavras e os vossos gestos, que todos se davam conta da presença do Espírito Santo em Vós, Esposa do Espírito Santo! Mãe, que tudo ponderáveis no vosso coração, afastai de mim a amargura, a cólera, a raiva, a prepotência… pontas soltas do nó da impaciência que quase me estrangula. Dai-me, ó Mãe querida, um pouco da doçura, da sabedoria, que guardais no vosso coração. Senhora do Pentecostes, rogai a Jesus que me conceda um novo sopro do Espírito Santo neste momento da minha vida. Vinde, Espírito Santo, e purificai-me!",
    invocacao: "Maria Desatadora dos Nós, rogai por mim!",
    fecho: "A Maria, Deus Lhe deu toda a honra, poder e glória!",
  },
  {
    texto: "Rainha de Misericórdia, confio-vos hoje este nó da minha vida: a ingratidão. Sou ingrato para com Deus e para com os irmãos, insensível, indiferente e, às vezes, até desdenhoso de tantas atenções e gestos de amizade que têm comigo. Trata-se de um nó que me aperta e quase sufoca, por saber que Deus espera outra atitude dos Seus amados filhos. Rogo-Vos, ó Mãe, enquanto o desenvencilhais, paciência, bonomia e tranquilidade de espírito. Que eu aprenda na vossa escola a ser perseverante na escuta da palavra viva de Jesus, na participação na Eucaristia, a recorrer com frequência ao sacramento da confissão, meios necessários e suficientes para a nossa identificação com o Mestre. Senhora, permanecei comigo e preparai-me para festejar, em cada dia, com os anjos, sobretudo com o meu anjo da guarda, tantas graças que Vós me alcançais de Jesus, vosso amado Filho. Amem. Aleluia!",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Toda formosa sois, ó Maria, Imaculada sois Vós!",
  },
  {
    texto: "Mãe Puríssima, que ouvistes de Jesus aquele conselho: “sede, portanto, prudentes como as serpentes e símplices como as pombas” (Mateus 10,16). Não sou simples como as pombas, e, muito menos, prudente como as serpentes, e, daí quantas situações complicadas surgem na minha vida! Também hoje venho até Vós para Vos suplicar que desateis mais este nó da minha vida, o nó da imprudência. Livrai-me das ciladas do inimigo. Deus Vos concedeu todo o poder sobre todos os demónios. Hoje, aqui e agora, renuncio a satanás, a qualquer ligação, mesmo que involuntária, que, com ele, tenha tido no passado, e proclamo Jesus como meu único Senhor e Salvador. Nossa Senhora Desatadora dos Nós, esmagai a cabeça dos demónios que rugem em volta de mim, para que eu preserve a minha cabeça, os juízos que faço, o entendimento das coisas, o verdadeiro discernimento. Obrigado, Mãe querida! Sangue Preciosíssimo de Jesus, salvai-me!",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Vós sois a glória de Jerusalém, a alegria da Igreja nossa mãe!",
  },
  {
    texto: "Virgem Mãe de Deus, rica em misericórdia, olhai a aflição deste vosso indigno filho e livrai-me deste nó do egoísmo que me faz viver centrado em mim. Preciso tanto da vossa visita… Visitai-me como visitastes Santa Isabel… Trazei-me Jesus, trazei-me o Espírito Santo! Como Isabel, que eu Vos reconheça como a Mãe do meu Senhor, e como ela fique cheio do Espírito Santo! Ensinai-me a ser corajoso na prática das virtudes da alegria, da humildade e da fé. Consagro-me a Vós, Senhora minha, como minha Mãe e Rainha. Quero que seja para Vós tudo o que sou e tudo o que tenho, os dons da minha alma, as minhas capacidades, os bens materiais, o meu coração, a minha casa, minha família… Tudo é vosso! Quero ser todo vosso, minha Mãe! Todo vosso, para sempre! Na contemplação do vosso Imaculado Coração, quero aprender convosco a fazer tudo o que Jesus me disser.",
    invocacao: "Nossa Senhora Desatadora dos Nós, rogai por mim!",
    fecho: "Vamos, pois, cheios de confiança, ao trono da graça!",
  },
  {
    texto: "Maria Santíssima, Advogada nossa, Desatadora dos Nós! Quero agradecer-Vos os nós que já desatastes ao longo desta novena: aqueles que, dia-a-dia fui colocando em vossas mãos e os outros, que eu me recusava a reconhecer apesar do aperto que sentia, e Vós, que me conheceis como a mãe conhece um filho, sabíeis estarem a estrangular a minha vida espiritual e a minha relação com os outros, neles pegastes e fostes desatando paulatinamente. Há ainda este nó que ficou para o último dia da novena e que tantos sofrimentos me causa, como Vós bem o sabeis… Na verdade são dois nós numa única laçada: o medo da morte e a relativização do pecado! Porquê o medo da morte que liberta e a relativização do pecado que pode levar à morte eterna? Com esses hábeis dedos de misericórdia, desembaraçai a minha vida desta complicação! Obrigado, Mãe, porque viestes a mim, me pegastes ao colo, me enxugastes as lágrimas e me consolastes o meu coração com mais uma graça que para mim alcançastes de Jesus.",
    invocacao: "Maria Desatadora dos Nós, rogai por mim!",
    fecho: "Sois o refúgio dos pecadores, para quem alcançais a graça do arrependimento e o dom da paz!",
  },
];

/* ── Progresso ─────────────────────────────────────────────────────────────────────────────────────────── */

export interface Novena { id: string; intencao: string | null; dias: string[]; concluida_em: string | null; created_at: string }

/** A novena mais recente (a em curso, ou a última concluída). */
export async function carregarNovena(): Promise<Novena | null> {
  const { data } = await supabase().from("novenas").select("id,intencao,dias,concluida_em,created_at")
    .eq("tipo", "desatadora").order("created_at", { ascending: false }).limit(1);
  return ((data as Novena[] | null) ?? [])[0] ?? null;
}

export async function novaNovena(intencao: string | null = null): Promise<Novena | null> {
  const { data } = await supabase().from("novenas").insert({ tipo: "desatadora", intencao }).select("id,intencao,dias,concluida_em,created_at").single();
  return (data as Novena | null) ?? null;
}

export async function salvarIntencao(id: string, intencao: string) {
  await supabase().from("novenas").update({ intencao: intencao.trim() || null }).eq("id", id);
}

/** Marca o próximo dia da novena como rezado hoje. */
export async function rezarDia(n: Novena): Promise<Novena> {
  const dias = [...n.dias, dayKey()].slice(0, 9);
  const concluida_em = dias.length === 9 ? new Date().toISOString() : null;
  await supabase().from("novenas").update({ dias, concluida_em }).eq("id", n.id);
  return { ...n, dias, concluida_em };
}

/** Desfaz o último dia marcado (marcou sem querer). */
export async function desfazerDia(n: Novena): Promise<Novena> {
  const dias = n.dias.slice(0, -1);
  await supabase().from("novenas").update({ dias, concluida_em: null }).eq("id", n.id);
  return { ...n, dias, concluida_em: null };
}
