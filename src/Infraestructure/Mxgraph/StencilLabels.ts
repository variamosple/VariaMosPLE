// Labels of the shapes drawn from a language, computed without evaluating any
// text of the shape.
//
// mxGraph draws a <text> node without "str" (or an <image> without "src") by
// evaluating the text of the node as JavaScript, when mxStencil.allowEval is
// true. The shapes come from the concrete syntax of a language, written by its
// author, so that evaluation ran the author's code in the session of every
// user of the language. The PLE now keeps allowEval false and replaces
// mxStencil.prototype.evaluateAttribute: a label is read from the attributes
// of the node, never from its code.
//
// Supported labels:
// - propertyname (one property, or several with format, linkedproperty and
//   linkedvalue) and dynamicproperties: the attributes the PLE has always
//   understood; the labels are the ones its generated code used to return;
// - the label functions already written in the languages of production,
//   recognized by their exact text (KNOWN_LABEL_FUNCTIONS) and computed here.
// Any other text gives no label. A new language uses propertyname and format.

export const KNOWN_LABEL_ATTRIBUTE = "knownlabel";

type Attributes = NamedNodeMap;
type Read = (name: string) => string | undefined;

const SKIPPED_DYNAMIC_PROPERTIES = ["uid", "label", "Name", "Selected", "type", "title"];

function readerOf(attributes: Attributes): Read {
  return (name: string) => {
    const attribute = attributes.getNamedItem(name);
    return attribute ? attribute.value : undefined;
  };
}

// Same result as the old generated code: a missing attribute made it throw,
// and the label was empty. Compared by identity (no Error subclass, whose
// instanceof does not survive the transpilation to ES5).
const MISSING_ATTRIBUTE = new Error("missing attribute");

function required(read: Read, name: string): string {
  const value = read(name);
  if (value === undefined) {
    throw MISSING_ATTRIBUTE;
  }
  return value;
}

const defined = (value: string) => value !== "undefined";

// Label functions found in the languages of production (2026-12-18, copy of
// the database): 17 nodes, 8 distinct functions, in Domain Requirement-AC,
// Sawyer et al, KAOS and Use cases and Misuse cases. Key: the text of the
// function without any white space.
const KNOWN_LABEL_FUNCTIONS: Record<string, (read: Read) => string | undefined> = {
  "function(shape){if(shape.state.cell.value.attributes['From'].value!=\"undefined\"&&shape.state.cell.value.attributes['To'].value!=\"undefined\")returnshape.state.cell.value.attributes['From'].value+\":\"+shape.state.cell.value.attributes['To'].value;}":
    (read) => {
      const from = required(read, "From");
      const to = required(read, "To");
      return defined(from) && defined(to) ? from + ":" + to : undefined;
    },
  "function(shape){if(shape.state.cell.value.attributes['PossibleValues'].value!=\"undefined\")return\"{\"+shape.state.cell.value.attributes['PossibleValues'].value+\"}\";}":
    (read) => {
      const values = required(read, "PossibleValues");
      return defined(values) ? "{" + values + "}" : undefined;
    },
  "function(shape){returnshape.state.cell.value.attributes['Status'].value;}":
    (read) => required(read, "Status"),
  "function(shape){varres=\"\";if(shape.state.cell.value.attributes['Identifier'].value!=\"undefined\")res+=shape.state.cell.value.attributes['Identifier'].value+\"\";if(shape.state.cell.value.attributes['Version'].value!=\"undefined\")res+=\"-\"+shape.state.cell.value.attributes['Version'].value;returnres;}":
    (read) => {
      let result = "";
      const identifier = required(read, "Identifier");
      if (defined(identifier)) result += identifier + " ";
      const version = required(read, "Version");
      if (defined(version)) result += "- " + version;
      return result;
    },
  "function(shape){returnshape.state.cell.value.attributes['StakeholderPriority'].value;}":
    (read) => required(read, "StakeholderPriority"),
  "function(shape){returnshape.state.cell.value.attributes['Description'].value;}":
    (read) => required(read, "Description"),
  "function(shape){returnshape.state.cell.value.attributes['Type'].value+\"-\"+shape.state.cell.value.attributes['StakeholderPriority'].value;}":
    (read) => required(read, "Type") + "-" + required(read, "StakeholderPriority"),
  "function(shape){returnshape.state.cell.value.attributes['Name'].value;}":
    (read) => required(read, "Name"),
};

const withoutWhiteSpace = (text: string) => text.replace(/\s+/g, "");

// Name of the known label function written in this text, or null.
export function knownLabelFunctionName(text: string): string | null {
  const key = withoutWhiteSpace(text);
  return Object.prototype.hasOwnProperty.call(KNOWN_LABEL_FUNCTIONS, key) ? key : null;
}

function splitToArray(value: string): string[] {
  return value.split(",").map((item) => item.trim());
}

function propertyLabel(node: Element, read: Read): string | undefined {
  const names = splitToArray(node.getAttribute("propertyname") || "");
  if (names.length === 1) {
    return read(names[0]);
  }
  const linkedProperty = node.getAttribute("linkedproperty");
  if (linkedProperty !== null) {
    const linkedValue = String(node.getAttribute("linkedvalue"));
    if (required(read, linkedProperty) !== linkedValue) {
      return undefined;
    }
  }
  const values = names.map((name) => required(read, name));
  const format = node.getAttribute("format") ?? "{0}";
  return format.replace(/\{(\d+)\}/g, (match, index) =>
    Number(index) < values.length ? values[Number(index)] : match
  );
}

function dynamicPropertiesLabel(attributes: Attributes, read: Read): string {
  const lines: string[] = [];
  for (const key of Object.getOwnPropertyNames(attributes)) {
    if (key.endsWith("_typeDescription")) continue;
    if (!Object.prototype.hasOwnProperty.call(attributes, key)) continue;
    if (!isNaN(Number(key))) continue;
    if (SKIPPED_DYNAMIC_PROPERTIES.includes(key)) continue;
    let value = required(read, key);
    const typeDescription = required(read, key + "_typeDescription");
    if (value === "Undefined") {
      value = typeDescription;
    }
    lines.push(key + ": " + value);
  }
  return lines.join("\r\n");
}

function attributesOfShape(shape: any): Attributes | null {
  const value = shape?.state?.cell?.value;
  return value && value.attributes ? value.attributes : null;
}

// Label of a <text> node of a stencil, from the attributes of the cell drawn.
export function computeStencilLabel(node: Element, shape: any): string | null {
  if (node.nodeName !== "text") {
    return null;
  }
  const attributes = attributesOfShape(shape);
  if (!attributes) {
    return null;
  }
  const read = readerOf(attributes);
  try {
    let label: string | undefined;
    if (node.getAttribute("dynamicproperties") !== null) {
      label = dynamicPropertiesLabel(attributes, read);
    } else if (node.getAttribute("propertyname") !== null) {
      label = propertyLabel(node, read);
    } else {
      const known = node.getAttribute(KNOWN_LABEL_ATTRIBUTE);
      const compute = known !== null && Object.prototype.hasOwnProperty.call(KNOWN_LABEL_FUNCTIONS, known)
        ? KNOWN_LABEL_FUNCTIONS[known]
        : null;
      label = compute ? compute(read) : undefined;
    }
    return label === undefined ? null : label;
  } catch (error) {
    if (error === MISSING_ATTRIBUTE) {
      return null;
    }
    throw error;
  }
}

// Prepares a stencil read from a language before mxGraph parses it: removes the
// text of every <text> and <image> node, in any part of the shape, so that
// nothing is left to evaluate. A known label function is replaced by its name,
// in KNOWN_LABEL_ATTRIBUTE. No assumption on the order of the children of the
// shape (a stencil may start with <connections>).
export function sanitizeStencil(shape: Element): void {
  const nodes = [shape, ...Array.from(shape.getElementsByTagName("*"))];
  for (const node of nodes) {
    if (node.nodeName !== "text" && node.nodeName !== "image") continue;
    const valueAttribute = node.nodeName === "text" ? "str" : "src";
    const text = node.textContent || "";
    if (node.nodeName === "text" && node.getAttribute(valueAttribute) === null
      && node.getAttribute("dynamicproperties") === null
      && node.getAttribute("propertyname") === null) {
      const known = knownLabelFunctionName(text);
      if (known !== null) {
        node.setAttribute(KNOWN_LABEL_ATTRIBUTE, known);
      } else {
        node.removeAttribute(KNOWN_LABEL_ATTRIBUTE);
      }
    }
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }
}

// Installs the evaluation-free labels on one mxGraph instance. Each call of the
// mxgraph factory makes its own classes: every instance is installed.
export function installStencilLabels(mx: any): void {
  mx.mxStencil.allowEval = false;
  mx.mxStencil.prototype.evaluateAttribute = function (node: Element, attribute: string, shape: any) {
    const result = node.getAttribute(attribute);
    if (result !== null) {
      return result;
    }
    return attribute === "str" ? computeStencilLabel(node, shape) : null;
  };
}
