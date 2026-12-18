import factory from 'mxgraph';
import { installStencilLabels } from "../../Infraestructure/Mxgraph/StencilLabels";

(window as any)['mxBasePath'] = 'assets/mxgraph';

const mx = factory({
  // not working see https://github.com/jgraph/mxgraph/issues/479
  mxBasePath: 'assets/mxgraph',
});

// No text of a language shape is evaluated (EV-133).
installStencilLabels(mx);

export default mx;