import RestrictionsUseCases from "./RestrictionsUseCases";
import LanguageUseCases from "./LanguageUseCases";
import {Language} from "../Entities/Language";
import {mockReturnedValue} from "../../../mockReturnedValue";
import {Element} from "../Entities/Element";
import {Relationship} from "../Entities/Relationship";
import {Model} from "../Entities/Model";


afterEach(() => {
  jest.clearAllMocks();
});

describe('all methods should work', ()=>{
  test('Getting restriction should return the right values', () => {
    // @ts-ignore
    jest.spyOn(LanguageUseCases.prototype, "getLanguagesDetail").mockImplementation(() => mockReturnedValue);
    let restrictionsUseCases = new RestrictionsUseCases();
    let languageUseCases = new LanguageUseCases();
    // @ts-ignore
    let languages: any = languageUseCases.getLanguagesDetail().data;
    let languageByName: Language = languageUseCases.getLanguageByName(
        'istar2',
        languages
    );

    let restrictions = restrictionsUseCases.getRestrictions(languageByName);

    expect(restrictions.quantity_element[0].min).toBe(3)
    expect(restrictions.quantity_element[0].max).toBe(2)
    expect(restrictions.quantity_element[0].element).toBe('RootFeatureForTest')

  });


  test('Applying restriction with restriction length < 1 ', async () => {

    //ARRANGE
    //Mocks
    // @ts-ignore
    jest.spyOn(LanguageUseCases.prototype, "getLanguagesDetail").mockImplementation(() => mockReturnedValue);
    const logSpy = jest.spyOn(console, 'log')
    //Variables
    let restrictionsUseCases = new RestrictionsUseCases();
    let languageUseCases = new LanguageUseCases();
    // @ts-ignore
    let languages: any = languageUseCases.getLanguagesDetail().data;
    let element: Element[]=[]
    let relationShip: Relationship[] = [] 
    let model = new Model('Model Id','Model Name','Type','LanguageId','Description','Author','Source',element, relationShip, "Type Engineering")

    let languageByName: Language = languageUseCases.getLanguageByName(
        'istar3',
        languages
    );
    let restrictions = await restrictionsUseCases.getRestrictions(languageByName);

    //ACT
    restrictionsUseCases.applyRestrictions(()=>{console.log('check');}, model, restrictions )

    //ASSERT
    expect(logSpy).toHaveBeenCalledWith('check');
    expect(logSpy).toHaveBeenCalledTimes(2); // expected 2 because console.log is called once in applyRestrictions and once in the testabove

  });


  test('Applying restriction with restriction length >= 1 ', async () => {

    //ARRANGE
    //Mocks
    // @ts-ignore
    jest.spyOn(LanguageUseCases.prototype, "getLanguagesDetail").mockImplementation(() => mockReturnedValue);
    //Variables
    let restrictionsUseCases = new RestrictionsUseCases();
    let languageUseCases = new LanguageUseCases();
    // @ts-ignore
    let languages: any = languageUseCases.getLanguagesDetail().data;
    // One more than the maximum of the language (2)
    let element = [1, 2, 3].map(() => ({ type: 'RootFeatureForTest' })) as Element[]
    const callback = jest.fn()
    let relationShip: Relationship[] = [] 
    let model = new Model('Model Id','Model Name','Type','LanguageType','Description','Author','Source',element, relationShip, "Type Engineering")
    let languageByName: Language = languageUseCases.getLanguageByName(
        'istar2',
        languages
    );
    let restrictions = await restrictionsUseCases.getRestrictions(languageByName);

    //
    // //ACT
    restrictionsUseCases.applyRestrictions(callback, model, restrictions)

    //ASSERT
    // Decided in the browser: no service is called
    expect(callback).toHaveBeenCalledTimes(1)
    expect(callback.mock.calls[0][0].data.state).toBe('DENIED')
  });

})
