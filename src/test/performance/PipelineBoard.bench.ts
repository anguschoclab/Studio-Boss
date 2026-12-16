import { describe, test } from "vitest";
import { Project, ProjectStatus } from "../../engine/types";

// Mock data setup
const statuses: ProjectStatus[] = [
  "development",
  "pitching",
  "production",
  "released",
  "post_release",
  "archived",
];

const generateProjects = (count: number): Project[] => {
  const projects: Project[] = [];
  for (let i = 0; i < count; i++) {
    projects.push({
      id: `proj-${i}`,
      title: `Project ${i}`,
      state: statuses[i % statuses.length],
    } as unknown as Project);
  }
  return projects;
};

const projects10000 = generateProjects(10000);

const COLUMNS: { status: ProjectStatus[]; title: string; color: string }[] = [
  { status: ["development"], title: "Development", color: "bg-secondary" },
  { status: ["pitching"], title: "Pitching", color: "bg-warning" },
  { status: ["production"], title: "Production", color: "bg-primary" },
  {
    status: ["released", "post_release", "archived"],
    title: "Released & Catalog",
    color: "bg-success",
  },
];

describe("PipelineBoard Grouping Performance", () => {
  test("Baseline (O(C * P))", async ({ bench }) => {
    await bench("Baseline (O(C * P))", () => {
      COLUMNS.map((col) => {
        const colProjects = projects10000.filter((p) => col.status.includes(p.state));
        return colProjects;
      });
    }).run();
  });

  test("Optimized (reduce)", async ({ bench }) => {
    await bench("Optimized (reduce)", () => {
      const grouped = projects10000.reduce(
        (acc, project) => {
          const s = project.state;
          if (!acc[s]) acc[s] = [];
          acc[s].push(project);
          return acc;
        },
        {} as Partial<Record<ProjectStatus, Project[]>>
      ) as Record<ProjectStatus, Project[]>;
      COLUMNS.map((col) => {
        return col.status.flatMap((status) => grouped[status] || []);
      });
    }).run();
  });
});
