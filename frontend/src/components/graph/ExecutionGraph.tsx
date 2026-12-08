import { useMemo } from "react";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type {
  AgentRole,
  AgentStageTrace,
  ExecutionTraceResponse,
} from "../../types/aura";
import { AgentGraphNode, type AgentFlowNode } from "./AgentGraphNode";

interface ExecutionGraphProps {
  trace: ExecutionTraceResponse;
  selectedAgent: AgentRole | null;
  onSelectAgent: (agent: AgentRole) => void;
}

const NODE_TYPES = {
  agentNode: AgentGraphNode,
};

const AGENT_GRAPH_META: Record<
  AgentRole,
  {
    label: string;
    subtitle: string;
    position: { x: number; y: number };
    usesGemini: boolean;
  }
> = {
  planner: {
    label: "1. Planner",
    subtitle: "Goal & policy decomposition",
    position: { x: 20, y: 155 },
    usesGemini: true,
  },
  investigation: {
    label: "2a. Investigation",
    subtitle: "Order & shipment lookup",
    position: { x: 340, y: 20 },
    usesGemini: true,
  },
  inventory: {
    label: "2b. Inventory",
    subtitle: "Single-SKU stock check",
    position: { x: 660, y: 20 },
    usesGemini: true,
  },
  inventory_analysis: {
    label: "2c. Inventory Analysis",
    subtitle: "Catalog risk & reorder intel",
    position: { x: 500, y: 290 },
    usesGemini: true,
  },
  resolution: {
    label: "3. Resolution",
    subtitle: "Action & email drafting",
    position: { x: 980, y: 155 },
    usesGemini: true,
  },
  reviewer: {
    label: "4. Reviewer / Safety",
    subtitle: "Policy & evidence audit",
    position: { x: 1300, y: 155 },
    usesGemini: true,
  },
};

const ALL_AGENTS: AgentRole[] = [
  "planner",
  "investigation",
  "inventory",
  "inventory_analysis",
  "resolution",
  "reviewer",
];

const CONDITIONAL_TOPOLOGY: { source: AgentRole; target: AgentRole }[] = [
  { source: "planner", target: "investigation" },
  { source: "investigation", target: "inventory" },
  { source: "inventory", target: "resolution" },
  { source: "planner", target: "inventory_analysis" },
  { source: "inventory_analysis", target: "resolution" },
  { source: "resolution", target: "reviewer" },
];

function edgeColor(eventType: string): string {
  switch (eventType) {
    case "retry":
      return "#f59e0b";
    case "replan":
      return "#f97316";
    case "halt":
      return "#f43f5e";
    default:
      return "#10b981";
  }
}

export function ExecutionGraph({
  trace,
  selectedAgent,
  onSelectAgent,
}: ExecutionGraphProps) {
  const { nodes, edges } = useMemo(() => {
    const stageByAgent = new Map<AgentRole, AgentStageTrace>();
    for (const s of trace.stages) {
      stageByAgent.set(s.agent, s);
    }

    const brevoStatus = trace.external_actions.email_draft
      ? trace.external_actions.email_draft.delivery_status ||
        (trace.external_actions.email_draft.sent ? "sent" : "not_sent")
      : null;

    const flowNodes: AgentFlowNode[] = ALL_AGENTS.map((agent) => {
      const meta = AGENT_GRAPH_META[agent];
      const stage: AgentStageTrace = stageByAgent.get(agent) ?? {
        agent,
        status: "not_executed",
        started_at: null,
        ended_at: null,
        duration_ms: null,
        input_summary: null,
        output_summary: null,
        tools_invoked: [],
        evidence_sources: [],
        attempts: 0,
      };

      return {
        id: agent,
        type: "agentNode",
        position: meta.position,
        data: {
          label: meta.label,
          subtitle: meta.subtitle,
          stage,
          selected: selectedAgent === agent,
          usesGemini: meta.usesGemini,
          brevoStatus: agent === "resolution" ? brevoStatus : null,
        },
        draggable: false,
        selectable: true,
      };
    });

    const executedPairs = new Set<string>();
    const flowEdges: Edge[] = trace.transitions.map((tr, idx) => {
      const key = `${tr.from_agent}->${tr.to_agent}`;
      executedPairs.add(key);
      const color = edgeColor(tr.event_type);
      const isSelfOrLoop =
        tr.event_type === "retry" || tr.event_type === "replan";

      return {
        id: `exec-${idx}-${key}`,
        source: tr.from_agent,
        target: tr.to_agent,
        label:
          tr.event_type === "transition"
            ? "handoff"
            : `${tr.event_type}: ${tr.reason.slice(0, 28)}`,
        animated:
          isSelfOrLoop ||
          trace.task_status === "running" ||
          trace.task_status === "pending",
        style: {
          stroke: color,
          strokeWidth: isSelfOrLoop ? 2.2 : 2,
          strokeDasharray: isSelfOrLoop ? "5 3" : undefined,
        },
        labelStyle: {
          fill: color,
          fontSize: 10,
          fontFamily: "JetBrains Mono, monospace",
        },
        labelBgStyle: {
          fill: "#0b0e11",
          fillOpacity: 0.9,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color,
        },
      };
    });

    for (const topo of CONDITIONAL_TOPOLOGY) {
      const key = `${topo.source}->${topo.target}`;
      if (!executedPairs.has(key)) {
        flowEdges.push({
          id: `topo-${key}`,
          source: topo.source,
          target: topo.target,
          style: {
            stroke: "#2d3744",
            strokeWidth: 1.25,
            strokeDasharray: "4 4",
            opacity: 0.55,
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: "#3b4757",
          },
        });
      }
    }

    return { nodes: flowNodes, edges: flowEdges };
  }, [trace, selectedAgent]);

  return (
    <div className="h-[460px] w-full overflow-hidden rounded-xl border border-[#1f262e] bg-[#0b0e11]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        onNodeClick={(_, node) => onSelectAgent(node.id as AgentRole)}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#1d242d" gap={20} size={1} />
        <Controls
          showInteractive={false}
          className="!border-[#252e38] !bg-[#13181f] !text-zinc-200 [&>button]:!border-[#252e38] [&>button]:!bg-[#13181f] [&>button]:!fill-zinc-300 hover:[&>button]:!bg-[#1a212a]"
        />
      </ReactFlow>
    </div>
  );
}
