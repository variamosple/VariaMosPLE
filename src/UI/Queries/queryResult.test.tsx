//@ts-nocheck
import { render, screen } from "@testing-library/react";
import QueryResult from "./queryResult";

jest.mock("../MxGEditor/mxgraph", () => ({}));
jest.mock("../../Application/Project/ProjectService", () => ({}));

const show = (props) => render(<QueryResult index={0} result={[{}, {}]} projectService={{}} onVisualize={() => {}} {...props} />);

test("a list cut by the time limit says so under the result", () => {
  show({ notice: "At least 2 solutions: the solver reached its time limit before listing them all." });
  expect(screen.getByRole("note").textContent).toContain("At least 2 solutions");
  expect(screen.getByText("Visualize")).toBeTruthy();
});

test("a complete list says nothing more", () => {
  show({ notice: null });
  expect(screen.queryByRole("note")).toBeNull();
});
