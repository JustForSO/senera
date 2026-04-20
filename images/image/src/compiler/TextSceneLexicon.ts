export type TextActionObjectKind = "auto" | "state";

export interface TextActionRule {
  action: string;
  objectKind: TextActionObjectKind;
  aliases: string[][];
}

export const TextActionRules: TextActionRule[] = [
  {
    action: "triggers",
    objectKind: "auto",
    aliases: [["trigger"], ["triggers"], ["invoke"], ["invokes"], ["activate"], ["activates"], ["dispatch"], ["dispatches"], ["触发"], ["调用"], ["激活"]]
  },
  {
    action: "requests",
    objectKind: "auto",
    aliases: [["request"], ["requests"], ["请求"]]
  },
  {
    action: "sends",
    objectKind: "auto",
    aliases: [["send"], ["sends"], ["发送"]]
  },
  {
    action: "connects",
    objectKind: "auto",
    aliases: [["connect"], ["connects"], ["connect", "to"], ["connects", "to"], ["连接"]]
  },
  {
    action: "opens",
    objectKind: "auto",
    aliases: [["open"], ["opens"], ["打开"]]
  },
  {
    action: "raises",
    objectKind: "auto",
    aliases: [["raise"], ["raises"], ["alert"], ["alarm"], ["产生"], ["告警"], ["报警"]]
  },
  {
    action: "becomes",
    objectKind: "state",
    aliases: [["become"], ["becomes"], ["change", "to"], ["changes", "to"], ["turn"], ["变为"], ["切换为"], ["改变"]]
  },
  {
    action: "enters",
    objectKind: "state",
    aliases: [["enter"], ["enters"], ["进入"]]
  },
  {
    action: "returns",
    objectKind: "state",
    aliases: [["return"], ["returns"], ["respond"], ["返回"], ["响应"]]
  },
  {
    action: "sets",
    objectKind: "state",
    aliases: [["set"], ["sets"], ["设置为"]]
  },
  {
    action: "toggles",
    objectKind: "state",
    aliases: [["toggle"], ["toggles"], ["switch"], ["切换"], ["关闭"]]
  }
];
