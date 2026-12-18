import editorMx from "../../UI/MxGEditor/mxgraph";
import infraMx from "./mxgraph";
import MxgraphUtils from "./MxgraphUtils";
import { computeStencilLabel, KNOWN_LABEL_ATTRIBUTE, sanitizeStencil } from "./StencilLabels";

declare global {
  interface Window {
    stencilCodeRan?: string[];
  }
}

// The typings of mxGraph do not declare allowEval nor evaluateAttribute.
const mx: any = editorMx;
const infra: any = infraMx;

const PAYLOAD = "function(shape){ window.stencilCodeRan.push('ran'); return 'injected'; }";

function parse(xml: string): Element {
  return mx.mxUtils.parseXml(xml).documentElement;
}

function shapeOf(attributes: Record<string, string>): any {
  const doc = mx.mxUtils.createXmlDocument();
  const value = doc.createElement("Element");
  for (const [name, content] of Object.entries(attributes)) {
    value.setAttribute(name, content);
  }
  return { state: { cell: { value } } };
}

function textNode(xml: string): Element {
  return parse(xml);
}

beforeEach(() => {
  window.stencilCodeRan = [];
});

describe("no text of a language shape is evaluated", () => {
  test("both mxGraph instances keep allowEval off", () => {
    expect(mx.mxStencil.allowEval).toBe(false);
    expect(infra.mxStencil.allowEval).toBe(false);
  });

  test("code in <image> and <text> of the background is removed and never run", () => {
    const shape = parse(
      "<shape name='Piege' w='100' h='50'><background>" +
        `<image x='0' y='0' w='10' h='10'>${PAYLOAD}</image>` +
        `<text x='0' y='0'>${PAYLOAD}</text>` +
        "<rect x='0' y='0' w='100' h='50'/></background>" +
        `<foreground><fillstroke/><text x='1' y='1'>${PAYLOAD}</text></foreground></shape>`
    );
    MxgraphUtils.modifyShape(shape);
    const nodes = Array.from(shape.getElementsByTagName("*")).filter(
      (node) => node.nodeName === "text" || node.nodeName === "image"
    );
    expect(nodes).toHaveLength(3);
    for (const node of nodes) {
      expect(node.textContent).toBe("");
    }
    const stencil = new mx.mxStencil(shape);
    const cellShape = shapeOf({ Name: "A" });
    for (const node of nodes) {
      const attribute = node.nodeName === "text" ? "str" : "src";
      expect(stencil.evaluateAttribute(node, attribute, cellShape)).toBeNull();
    }
    expect(window.stencilCodeRan).toEqual([]);
  });

  test("code left in a node is not run, even when the shape was not sanitized", () => {
    const node = textNode(`<text x='0' y='0'>${PAYLOAD}</text>`);
    const stencil = new mx.mxStencil(parse("<shape><foreground/></shape>"));
    expect(stencil.evaluateTextAttribute(node, "str", shapeOf({}))).toBeNull();
    expect(window.stencilCodeRan).toEqual([]);
  });

  test("an attribute value is still used as is", () => {
    const stencil = new mx.mxStencil(parse("<shape><foreground/></shape>"));
    expect(stencil.evaluateAttribute(textNode("<text str='Fixed'/>"), "str", shapeOf({}))).toBe("Fixed");
    expect(stencil.evaluateAttribute(textNode("<image src='a.png'/>"), "src", shapeOf({}))).toBe("a.png");
  });

  test("the four label attributes are read as names, not as code", () => {
    const node = textNode(
      "<text propertyname=\"A'];window.stencilCodeRan.push('x');//,B\" format=\"{0}'+window.stencilCodeRan.push('y')+'{1}\"/>"
    );
    sanitizeStencil(node);
    expect(computeStencilLabel(node, shapeOf({ A: "1", B: "2" }))).toBeNull();
    expect(window.stencilCodeRan).toEqual([]);
  });
});

describe("shape of the stencil (PLS-65)", () => {
  test("a stencil that starts with <connections> keeps its foreground labels", () => {
    const shape = parse(
      "<shape><connections><constraint x='0' y='0'/></connections><background><rect x='0' y='0' w='1' h='1'/></background>" +
        "<foreground><text propertyname='Name'>old code</text></foreground></shape>"
    );
    MxgraphUtils.modifyShape(shape);
    const text = shape.getElementsByTagName("text")[0];
    expect(text.textContent).toBe("");
    expect(computeStencilLabel(text, shapeOf({ Name: "Goal 1" }))).toBe("Goal 1");
  });

  test("a stencil with a single child does not throw", () => {
    expect(() => MxgraphUtils.modifyShape(parse("<shape><background/></shape>"))).not.toThrow();
  });
});

describe("labels computed from attributes", () => {
  test("one property", () => {
    const node = textNode("<text propertyname='Name' format='ignored {0}'/>");
    expect(computeStencilLabel(node, shapeOf({ Name: "Feature" }))).toBe("Feature");
    expect(computeStencilLabel(node, shapeOf({}))).toBeNull();
  });

  test("several properties with a format", () => {
    const node = textNode("<text propertyname='Min, Max' format='[{0}..{1}]'/>");
    expect(computeStencilLabel(node, shapeOf({ Min: "1", Max: "{0}" }))).toBe("[1..{0}]");
    expect(computeStencilLabel(node, shapeOf({ Min: "1" }))).toBeNull();
  });

  test("several properties shown only for the linked value", () => {
    const node = textNode("<text propertyname='Min,Max' format='({0}..{1})' linkedproperty='Type' linkedvalue='Range'/>");
    expect(computeStencilLabel(node, shapeOf({ Min: "0", Max: "3", Type: "Range" }))).toBe("(0..3)");
    expect(computeStencilLabel(node, shapeOf({ Min: "0", Max: "3", Type: "Xor" }))).toBeNull();
  });

  test("dynamic properties", () => {
    const node = textNode("<text dynamicproperties='true'/>");
    const shape = shapeOf({
      uid: "1",
      Name: "N",
      label: "L",
      Cost: "5",
      Cost_typeDescription: "Integer",
      Unit: "Undefined",
      Unit_typeDescription: "String",
    });
    expect(computeStencilLabel(node, shape)).toBe("Cost: 5\r\nUnit: String");
  });

  test("no cell, no label", () => {
    expect(computeStencilLabel(textNode("<text propertyname='Name'/>"), {})).toBeNull();
    expect(computeStencilLabel(textNode("<image/>"), shapeOf({ Name: "A" }))).toBeNull();
  });
});

describe("label functions of the languages of production", () => {
  const known = (code: string, attributes: Record<string, string>) => {
    const node = textNode(`<text x='0' y='0'><![CDATA[${code}]]></text>`);
    sanitizeStencil(node);
    expect(node.getAttribute(KNOWN_LABEL_ATTRIBUTE)).not.toBeNull();
    expect(node.textContent).toBe("");
    return computeStencilLabel(node, shapeOf(attributes));
  };

  test("cardinality", () => {
    const code = `function(shape)
\t\t\t{
\t\t\t\tif(shape.state.cell.value.attributes['From'].value!="undefined" && shape.state.cell.value.attributes['To'].value!="undefined")
                                  return shape.state.cell.value.attributes['From'].value+":"+shape.state.cell.value.attributes['To'].value;
\t\t\t}`;
    expect(known(code, { From: "0", To: "n" })).toBe("0:n");
    expect(known(code, { From: "undefined", To: "n" })).toBeNull();
  });

  test("possible values", () => {
    const code = `function(shape) { if(shape.state.cell.value.attributes['PossibleValues'].value!="undefined") return "{"+shape.state.cell.value.attributes['PossibleValues'].value+"}"; }`;
    expect(known(code, { PossibleValues: "a,b" })).toBe("{a,b}");
  });

  test("identifier and version", () => {
    const code = `function(shape) { var res=""; if(shape.state.cell.value.attributes['Identifier'].value!="undefined") res+=shape.state.cell.value.attributes['Identifier'].value+" "; if(shape.state.cell.value.attributes['Version'].value!="undefined") res+="- "+shape.state.cell.value.attributes['Version'].value; return res; }`;
    expect(known(code, { Identifier: "R1", Version: "2" })).toBe("R1 - 2");
    expect(known(code, { Identifier: "undefined", Version: "2" })).toBe("- 2");
  });

  test("single attributes and type with priority", () => {
    const single = (name: string) => `function(shape) { return shape.state.cell.value.attributes['${name}'].value; }`;
    for (const name of ["Status", "StakeholderPriority", "Description", "Name"]) {
      expect(known(single(name), { [name]: "v-" + name })).toBe("v-" + name);
    }
    const typed = `function(shape) { return shape.state.cell.value.attributes['Type'].value+"-"+shape.state.cell.value.attributes['StakeholderPriority'].value; }`;
    expect(known(typed, { Type: "Security", StakeholderPriority: "High" })).toBe("Security-High");
  });

  test("an unknown function gives no label", () => {
    const node = textNode("<text>function(shape) { return shape.state.cell.value.attributes['Other'].value; }</text>");
    node.setAttribute(KNOWN_LABEL_ATTRIBUTE, "toString");
    sanitizeStencil(node);
    expect(node.getAttribute(KNOWN_LABEL_ATTRIBUTE)).toBeNull();
    expect(computeStencilLabel(node, shapeOf({ Other: "x" }))).toBeNull();
  });
});
