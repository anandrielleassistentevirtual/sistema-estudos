import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      { source: "/anki", destination: "/idiomas/anki", permanent: true },
      { source: "/idiomas/playlist", destination: "/idiomas", permanent: false },
      { source: "/calendario", destination: "/#calendario", permanent: true },
      { source: "/fila", destination: "/biblioteca", permanent: true },
      { source: "/biblioteca/fila", destination: "/biblioteca", permanent: true },
      // Notas: a Inbox e as Atômicas viraram o Fichário; as Literárias viraram Livros (com a mesa de cada livro)
      { source: "/notas/atomicas", destination: "/notas", permanent: true },
      { source: "/notas/literarias", has: [{ type: "query", key: "livro", value: "(?<livro>[0-9a-f-]+)" }], destination: "/notas/livros/:livro", permanent: true },
      { source: "/notas/literarias", destination: "/notas/livros", permanent: true },
      // as anotações das aulas saíram das Notas e foram para os Estudos
      { source: "/notas/aulas", destination: "/estudos/anotacoes", permanent: true },
    ];
  },
};

export default nextConfig;
