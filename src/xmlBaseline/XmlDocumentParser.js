import { XMLParser, XMLValidator } from "fast-xml-parser";

import {
  buildXmlDocumentErrorMessage,
  getXmlSyntaxValidationFailedMessage
} from "../prompts/index.js";
import {
  getToolCallArgumentsElementPath,
  TOOL_CALL_ELEMENT_NAME,
  TOOL_CALLS_ROOT_ELEMENT_NAME,
  TOOL_NAME_ATTRIBUTE_NAME,
  TOOL_CALL_ID_ATTRIBUTE_NAME,
  XML_PARSER_OPTIONS
} from "./XmlBaselineConstants.js";
import { buildXmlLocationMap } from "./XmlLocationMap.js";
import { asOptionalString, asRecord } from "./XmlValueUtilities.js";

const xmlParser = new XMLParser(XML_PARSER_OPTIONS);

export function parseXmlDocument(xml, options = {}) {
  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    const error = validation.err;
    return {
      ok: false,
      issue: {
        phase: "xml_syntax",
        code: error.code ?? "xml_validation_failed",
        message: error.msg ?? getXmlSyntaxValidationFailedMessage(options),
        line: error.line ?? null,
        column: error.col ?? null
      }
    };
  }

  const document = xmlParser.parse(xml);
  return {
    ok: true,
    value: {
      document,
      locations: buildXmlLocationMap(xml)
    }
  };
}

export function extractToolCallBlock(document, options = {}) {
  const toolCallsRoot = asRecord(
    document[TOOL_CALLS_ROOT_ELEMENT_NAME],
    buildXmlDocumentErrorMessage(
      {
        messageKind: "root_element",
        elementName: TOOL_CALLS_ROOT_ELEMENT_NAME
      },
      options
    )
  );
  const rawToolCalls = toolCallsRoot[TOOL_CALL_ELEMENT_NAME];
  if (rawToolCalls === undefined) {
    throw new Error(
      buildXmlDocumentErrorMessage(
        {
          messageKind: "child_element",
          elementName: TOOL_CALL_ELEMENT_NAME,
          parentName: TOOL_CALLS_ROOT_ELEMENT_NAME
        },
        options
      )
    );
  }

  const toolCallNodes = Array.isArray(rawToolCalls) ? rawToolCalls : [rawToolCalls];
  return {
    toolCalls: toolCallNodes.map((node, index) => extractToolCallEnvelope(node, index))
  };
}

function extractToolCallEnvelope(node, index) {
  const toolCall = asRecord(
    node,
    `Invalid <${TOOL_CALL_ELEMENT_NAME}> element.`
  );

  return {
    tool: asOptionalString(toolCall[`@_${TOOL_NAME_ATTRIBUTE_NAME}`]),
    callId: asOptionalString(toolCall[`@_${TOOL_CALL_ID_ATTRIBUTE_NAME}`]),
    argumentsNode: toolCall.arguments ?? {},
    argumentsElementPath: getToolCallArgumentsElementPath(index)
  };
}
