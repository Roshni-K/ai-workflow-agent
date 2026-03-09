import { NodeValidatorPlugin } from "../types";
import { codeCompletenessMetric } from "../metrics/codegen/plugins/codeCompletenessMetric";
import { CodeHealthCheckMetric} from "../metrics/codegen/plugins/codeHealthCheck";

/**
 * Code Generation Node Validator
 * Provides all validation metrics in a single method for streamlined validation.
 */
const CodeGenConfig: NodeValidatorPlugin = {
  node: 'codegen',
  metrics: [
    CodeHealthCheckMetric,
    codeCompletenessMetric
  ],
};

export default CodeGenConfig;