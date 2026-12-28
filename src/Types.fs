namespace App

open System

module Types =
    type Lane = Chord | Lyric

    type Beats = Beats of int with
        static member (+) (Beats a, Beats b) : Beats = Beats (a + b)
        static member (-) (Beats a, Beats b) : Beats = Beats (a - b)
        static member (%) (Beats a, Beats b) : Beats = Beats (a % b)
        member this.v =
            let (Beats v) = this
            v
    type Bars = Bars of int with
        member this.v =
            let (Bars v) = this
            v
    

    type Cursor = {
        beatIndex: Beats
        lane: Lane
    }

    type LyricEventMode =
    | Auto
    | FixedLength of Beats    

    type LyricEvent = {
        text: string
        mode: LyricEventMode
    }

    type ChordEvent = {
        text: string
    }
    
    type SectionEvent = {
        id: Guid
        name: string
        padding: Bars
    }

    type Editing =
    | Idle
    | EditingBeat of Cursor * draft: string
    | EditingSection of Bars * SectionEvent

    type Msg =
    | ClickBeat of beatIndex: Beats * lane: Lane
    | InputText of string
    | EditSection of Bars
    | SetSectionName of string
    | SetPadding of Bars
    | SaveSection
    | RemoveSectionLabel of Bars
    | CancelSection
    | SetSongLength of Bars
    | Commit
    | Cancel        
            
    type Model = {
        editing: Editing
        songLength: Bars
        editableBars: Bars
        lyrics: Map<Beats, LyricEvent>
        chords: Map<Beats, ChordEvent>
        sections: Map<Bars, SectionEvent>
    }
    with
        member this.cursor =
            match this.editing with EditingBeat (cursor, _) -> Some cursor | _ -> None
        member this.draft =
            match this.editing with EditingBeat (_, text) -> Some text | _ -> None
        member this.sectionDraft =
            match this.editing with EditingSection (bar, section) -> Some (bar, section) | _ -> None

    type RenderContext = {
        beatsPerMeasure: Beats
        barsPerRow: Bars
        editableBars: Bars
        dispatch: Msg -> unit
    }
