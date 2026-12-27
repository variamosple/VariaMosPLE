// Loaded by react-scripts before each test file. jsdom lacks these browser
// features, which the application and its dependencies read when they load.
import axios from "axios";
import { webcrypto } from "crypto";
import { TextDecoder, TextEncoder } from "util";

const define = (name: string, value: unknown) => {
  if (!(name in globalThis)) {
    Object.defineProperty(globalThis, name, {
      value,
      configurable: true,
      writable: true,
    });
  }
};

// yjs draws its client ids from crypto and encodes its updates
define("crypto", webcrypto);
define("TextEncoder", TextEncoder);
define("TextDecoder", TextDecoder);

// react-bootstrap asks for the width of the screen
define("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  addListener: () => undefined,
  removeListener: () => undefined,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
}));

// No test reaches the network: a request without its own mock stays pending.
// Several screens send one when they mount, and its failure, which nothing
// catches, would stop the Jest process in the middle of another test.
axios.defaults.adapter = () => new Promise(() => undefined);
