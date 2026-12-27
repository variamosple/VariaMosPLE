import {render} from "@testing-library/react";
import '@testing-library/jest-dom/extend-expect';
import ProjectService from "../../Application/Project/ProjectService";
import DiagramEditor from "./DiagramEditor";

// There is only the render method
test('The diagram editor should be visible', ()=>{
    let project_service = new ProjectService();
    render(<DiagramEditor projectService={project_service} />);

    expect(document.querySelector('#EditorPannel')).toBeVisible();
});
