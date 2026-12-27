import {fireEvent, render, screen} from "@testing-library/react";
import '@testing-library/jest-dom/extend-expect';
import ProjectService from "../../Application/Project/ProjectService";
import NavBar from "./navBar";

describe('The navbar should be displayed', ()=>{

    test('The download button should be visible and download the project', ()=>{
        const project_service = new ProjectService();
        const exportProject = jest.spyOn(project_service, "exportProject").mockImplementation(() => {});
        render(<NavBar projectService={project_service} />);

        const button = screen.getByTitle("Download project");
        expect(button).toBeVisible();
        fireEvent.click(button);
        expect(exportProject).toHaveBeenCalledTimes(1);
    })
    test('The setting button should be visible and open the project management', ()=>{
        const project_service = new ProjectService();
        render(<NavBar projectService={project_service} />);

        // The button that Bootstrap listens to is hidden
        const opener = document.getElementById("projectManagement") as HTMLElement;
        const onOpen = jest.fn();
        opener.addEventListener("click", onOpen);
        expect(opener).not.toBeVisible();

        const button = screen.getByTitle("Settings");
        expect(button).toBeVisible();
        fireEvent.click(button);
        expect(onOpen).toHaveBeenCalledTimes(1);
    })
})
