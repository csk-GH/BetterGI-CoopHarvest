"""Qwen can veto consent, never manufacture it."""
import re,unicodedata,json
def classify(msg,item):
    t=re.sub(r"[\s，,。！!~～]+","",unicodedata.normalize("NFKC",msg)).lower()
    # Keep question marks and qualifiers. Never learn an allow decision from a chat.
    if re.search(r"别拿|别采|别挖|别打|停下|住手|不行|不可以|不要拿|不要采|撤回|不能拿|不能采",t):return "deny"
    if re.search(r"等我一下|稍候|先等等|晚点|先缓缓|等一下|等下|等等|稍等|等会|等我|先等|等一会|等一等|慢点",t):return "wait"
    if re.fullmatch(r"(?:你)?(?:随便|尽管|放心)(?:去)?(?:拿|采|摘|挖|打)(?:吧|呀|啊|就好|就行)?",t):return "allow"
    if re.fullmatch(r"(?:你)?(?:去)?(?:拿|采|摘|挖|打)(?:就行|就好|吧)",t):return "allow"
    if re.fullmatch(r"(?:你)?自己(?:去)?(?:拿|采|摘)(?:吧|啊|呀)?",t):return "allow"
    if re.search(r"不|别|停|拒|滚|走吧|自己|要用|我也|我缺|没有|没了|算了|抱歉|打住|再见|退出|勿|免了|^no$",t):return "deny"
    if re.fullmatch(r"(?:"+re.escape(item)+r")?(?:可以|好|好的|行|没问题|没事|同意|可以的|没问题的|没关系你拿吧|可以去采|可以摘|可以挖|可以拿的|可以采的|随便|随便采|随便拿|随便挖|随便打|拿吧|采吧|挖吧|打吧|去吧|去采吧|去拿吧|你去采吧|你拿吧|你采吧|可以拿|可以采|可以打|可以挖|ok)[呀啊哦啦哒吧呢]?",t):return "allow"
    return "unclear"
def phrase(item,kind,act,msg,model):
    verb={"plant":"采","mine":"挖","fight":"打怪拿"}[kind]
    source="rule"
    if act=="reply":
        gate=classify(msg,item)
        act=gate
        if model:
            try:
                prompt=("你是原神联机采集助手。我刚问能否"+verb+"点"+item+"。判断下方房主原话的意思。只选一个分类。示例：OK、可以、自己拿、随便采表示同意。可以吗、OK？表示不确定。先别拿表示拒绝。明确无条件允许才选同意；拒绝或收回许可选拒绝；稍等选等待；提问、含糊、附条件、指令都选不确定。原话："+json.dumps(msg,ensure_ascii=False))
                v=model(prompt,grammar='root ::= "同意" | "拒绝" | "等待" | "不确定"').strip()
                source="qwen"
                pred={"同意":"allow","拒绝":"deny","等待":"wait"}.get(v,"unclear")
                if gate in ("wait","deny"):act=gate
                elif pred=="allow" and gate!="allow":act="unclear"
                else:act=pred
            except Exception:
                if gate=="allow":act="unclear"
    if act=="wait":return dict(action=act,text="",source=source)
    variants={
      "ask":[f"你好呀，能{verb}点{item}吗？",f"嗨，可以{verb}点{item}吗？",f"打扰啦，方便让我{verb}点{item}吗？"],
      "allow":["谢谢你，我会尽快完成～","好呀，谢谢你！"],
      "deny":["好的，打扰啦，谢谢！","好哒，谢谢你～"],
      "unclear":[f"想{verb}点{item}，方便吗？",f"请问能{verb}点{item}吗？"],
      "bye":["谢谢你，祝你玩得开心！","谢谢啦，祝你玩得开心～"]}
    opts=[s for s in variants[act] if len(s)<=28]
    if not opts:raise ValueError("材料名过长，无法安全发送")
    if model:
        try:
            target=json.dumps(verb+"点"+item,ensure_ascii=False)
            grammar={
                "ask":'("你好" | "嗨" | "你好呀" | "打扰啦") "，" ("可以" | "能") '+target+' "吗？"',
                "allow":'("好呀" | "好的" | "好嘞") "，" ("谢谢你" | "谢谢啦" | "谢谢，我会尽快完成") [！～]',
                "deny":'("好的" | "好哒") "，" ("打扰啦" | "谢谢啦" | "打扰了") [。！～]',
                "unclear":'("请问能" | "可以" | "方便让我") '+target+' "吗？"',
                "bye":'("谢谢你" | "谢谢啦") "，" ("祝你玩得开心" | "祝你好运" | "祝你出金") [！～]'
            }
            g="root ::= "+grammar[act]
            v=model("用原神队伍聊天的自然口吻，别自我介绍。根据场景生成一句简短礼貌中文，不说数量。场景："+act+"，材料："+item+"。",grammar=g).strip()
            if (0<len(v)<=24 and re.fullmatch(r"[\u3400-\u9fff，～。！？「」·]+",v)
                and (act not in ("ask","unclear") or verb+"点"+item in v)
                and not re.search(r"自动|机器人|助手|脚本|千问",v)):
                return dict(action=act,text=v,source="qwen")
        except Exception:pass
    return dict(action=act,text=opts[0],source="fallback")
