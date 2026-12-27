"use client";

import ForceGraph3D, { type ForceGraphMethods } from "react-force-graph-3d";
import SpriteText from "three-spritetext";
import * as THREE from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { useEffect, useMemo, useRef, useState } from "react";

export type GNode = { id: string; about: string; weight: number; fav: boolean; recent: boolean };
export type GLink = { source: string; target: string; kind: string; label: string; weather: string };

const KIND_COLOR: Record<string, string> = {
  family: "#d9b56f",
  romance: "#ff6f8e",
  friendship: "#6cc9b0",
  rivalry: "#ff5a36",
  acquaintance: "#8fa3ff",
  work: "#c3a0ff",
  other: "#7d7b86",
};

/** People as lit nodes, ties as threads that carry light; it slowly turns until touched. */
export default function Graph3D({
  nodes,
  links,
  selected,
  onSelect,
}: {
  nodes: GNode[];
  links: GLink[];
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  const fg = useRef<ForceGraphMethods | undefined>(undefined);
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const touched = useRef(false);
  const [ready, setReady] = useState(false);
  const data = useMemo(() => ({ nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })) }), [nodes, links]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // bloom for the glow, a slow orbit until the reader touches it
  useEffect(() => {
    const g = fg.current;
    if (!g) return;
    const bloom = new UnrealBloomPass(new THREE.Vector2(size.w, size.h), 1.1, 0.6, 0.12);
    g.postProcessingComposer().addPass(bloom);
    g.d3Force("charge")?.strength(-90);
    let angle = 0;
    const id = setInterval(() => {
      if (touched.current) return;
      angle += 0.0025;
      const d = 230;
      g.cameraPosition({ x: d * Math.sin(angle), z: d * Math.cos(angle), y: 40 });
    }, 30);
    return () => {
      clearInterval(id);
      g.postProcessingComposer().removePass(bloom);
    };
    // once the graph exists (size changes keep the same bloom)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <div
      ref={wrap}
      className="absolute inset-0"
      onPointerDown={() => {
        touched.current = true;
      }}
    >
      <ForceGraph3D
        ref={fg}
        width={size.w}
        height={size.h}
        graphData={data}
        backgroundColor="rgba(0,0,0,0)"
        showNavInfo={false}
        nodeRelSize={4}
        nodeVal={(n) => 1 + (n as GNode).weight * 5}
        nodeThreeObject={(n) => {
          const node = n as GNode;
          const group = new THREE.Group();
          const r = 3 + node.weight * 6;
          const col = selected === node.id ? "#ffffff" : node.fav ? "#ff5a36" : node.recent ? "#ffb39e" : "#8fa3ff";
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(r, 24, 24),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95 }),
          );
          const halo = new THREE.Mesh(
            new THREE.SphereGeometry(r * 2.2, 24, 24),
            new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.08 }),
          );
          group.add(halo, core);
          const label = new SpriteText(node.id, 6, "rgba(236,235,230,0.95)");
          label.fontFace = "Georgia, serif";
          label.position.y = r + 7;
          group.add(label);
          return group;
        }}
        linkColor={(l) => KIND_COLOR[(l as GLink).kind] ?? KIND_COLOR.other}
        linkOpacity={0.55}
        linkWidth={(l) => ((l as GLink).weather === "storm" ? 1.4 : 0.7)}
        linkDirectionalParticles={(l) => ((l as GLink).kind === "romance" || (l as GLink).weather === "storm" ? 3 : 1)}
        linkDirectionalParticleWidth={1.6}
        linkDirectionalParticleSpeed={0.004}
        linkDirectionalParticleColor={(l) => KIND_COLOR[(l as GLink).kind] ?? "#ffffff"}
        linkLabel={(l) => `<span style="font:12px Georgia,serif;color:#ecebe6">${(l as GLink).label}</span>`}
        onNodeClick={(n) => {
          touched.current = true;
          onSelect((n as GNode).id);
          const g = fg.current;
          const p = n as { x?: number; y?: number; z?: number };
          if (g && p.x != null) {
            const k = 1 + 90 / Math.hypot(p.x, p.y ?? 0, p.z ?? 1);
            g.cameraPosition({ x: p.x * k, y: (p.y ?? 0) * k, z: (p.z ?? 0) * k }, p as { x: number; y: number; z: number }, 1200);
          }
        }}
        onBackgroundClick={() => onSelect(null)}
        onEngineTick={() => {
          if (!ready) setReady(true);
        }}
      />
    </div>
  );
}
