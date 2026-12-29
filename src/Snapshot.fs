module App.Snapshot

open App.Types
open System

// Only plain values cross the storage boundary. Positions are zero-based.
type Section = {| bar: int; id: string; name: string; padding: int |}
type Score = {|
    length: int
    chords: (int * string) array
    autoSpelling: int array option
    lyrics: (int * string * int) array
    sections: Section array
    beatDraft: (int * string * string) option
    sectionDraft: Section option
|}

let private section (bar: Bars) (s: SectionEvent) : Section =
    {| bar = bar.v; id = string s.id; name = s.name; padding = s.padding.v |}

let encode (model: Model) : Score =
    {| length = model.songLength.v
       chords = [| for KeyValue(i, c) in model.chords -> i.v, c.text |]
       autoSpelling = Some [| for KeyValue(i, c) in model.chords do if c.automatic then yield i.v |]
       lyrics = [| for KeyValue(i, l) in model.lyrics ->
                       i.v, l.text, (match l.mode with Auto -> 0 | FixedLength n -> n.v) |]
       sections = [| for KeyValue(i, s) in model.sections -> section i s |]
       beatDraft =
           match model.editing with
           | EditingBeat (c, text) -> Some (c.beatIndex.v, (if c.lane = Chord then "chord" else "lyric"), text)
           | _ -> None
       sectionDraft = model.sectionDraft |> Option.map (fun (i, s) -> section i s) |}

let private toSection (s: Section) =
    Bars s.bar, { id = Guid.Parse s.id; name = s.name; padding = Bars s.padding }

let decode (initial: Model) (data: Score) =
    let automatic = data.autoSpelling |> Option.defaultValue [||] |> Set.ofArray
    { initial with
        songLength = Bars data.length
        chords = data.chords |> Array.map (fun (i, text) ->
            Beats i, { text = text; automatic = Set.contains i automatic }) |> Map.ofArray
        lyrics = data.lyrics |> Array.map (fun (i, text, n) ->
            Beats i, { text = text; mode = if n = 0 then Auto else FixedLength (Beats n) }) |> Map.ofArray
        sections = data.sections |> Array.map toSection |> Map.ofArray
        editing =
            match data.beatDraft, data.sectionDraft with
            | Some (beat, lane, text), _ ->
                EditingBeat ({ beatIndex = Beats beat; lane = if lane = "chord" then Chord else Lyric }, text)
            | _, Some s ->
                let bar, draft = toSection s
                EditingSection (bar, draft)
            | _ -> Idle }
