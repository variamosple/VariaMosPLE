import {Model} from "./Model";
import {Element} from "./Element";
import {Relationship} from "./Relationship";


test('The constructor should give the right values', () => {

  let elements: Element[] = []
  let relationships: Relationship[] = []
 
  let model = new Model('Model Id','Model Name','Type','LanguageId','Description','Author','Source',elements, relationships, "Type Engineering")


  expect(model.id).toBe('Model Id');
  expect(model.name).toBe('Model Name');
  expect(model.elements).toBe(elements);
  expect(model.relationships).toBe(relationships);
  expect(model.type).toBe('Type');
  expect(model.languageId).toBe('LanguageId');
  expect(model.description).toBe('Description');
  expect(model.author).toBe('Author');
  expect(model.source).toBe('Source');
  expect(model.typeEngineering).toBe('Type Engineering');
});


