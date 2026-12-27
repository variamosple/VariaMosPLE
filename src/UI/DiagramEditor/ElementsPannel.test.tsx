import {render, screen} from "@testing-library/react";
import '@testing-library/jest-dom/extend-expect';
import ProjectService from "../../Application/Project/ProjectService";
import ElementsPannel from "./ElementsPannel";

// There is only the render method
test('The element panel should be visible', ()=>{
  // screen.getByRole('')
    let project_service = new ProjectService();
    render(<ElementsPannel projectService={project_service} />);

    expect(screen.getByTitle('Elements')).toBeVisible();
});
