import { MetricConfig } from "../types";

export const codeCompletenessConfig: MetricConfig = {
    name: 'code_completeness_score',
    stage: 'build',
    threshold: 0.8,
    weight: 0.5,
}

export const documentationConfig: MetricConfig = {
    name: 'documentation_score',
    stage: 'build',
    threshold: 0.7,
    weight: 0.15,
};

export const namingConventionConfig: MetricConfig = {
    name: 'naming_convention_score',
    stage: 'build',
    threshold: 0.8,
    weight: 0.1,
};

export const errorHandlingConfig: MetricConfig = {
    name: 'error_handling_score',
    stage: 'build',
    threshold: 0.7,
    weight: 0.2,
};

export const codeHealthCheckConfig: MetricConfig = {
    name: 'code_health_check_score',
    stage: 'build',
    threshold: 0.8,
    weight: 0.5,
}

export const overallScoreThreshold = 0.75;
