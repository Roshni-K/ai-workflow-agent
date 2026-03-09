export interface ExtractedCodeInfo {
  functions: string[];
  classes: string[];
  imports: string[];
  exports: string[];
}

export interface DetailedFunctionInfo {
  name: string;
  async: boolean;
  exported: boolean;
}

export interface DetailedImportInfo {
  module: string;
  isLocal: boolean;
  names: string[];
}

export interface DetailedClassInfo {
  name: string;
  exported: boolean;
  extends?: string;
}

export interface DetailedTypeInfo {
  name: string;
  type: 'interface' | 'type' | 'enum';
  exported: boolean;
}

export interface LLMValidationRequest {
    prompt: string;
    temperature?: number;
    maxTokens?: number;
}
