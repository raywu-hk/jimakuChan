-------------------- MODULE CaptionDisplay --------------------
EXTENDS FiniteSets, TLC

CONSTANTS
    Slots,
    InterimTexts,
    FinalTexts,
    TimerIds,
    Empty,
    NoTimer

ASSUME
    /\ Empty \notin InterimTexts
    /\ Empty \notin FinalTexts
    /\ NoTimer \notin TimerIds
    /\ InterimTexts \cap FinalTexts = {}

TextValues == InterimTexts \cup FinalTexts \cup {Empty}
Kinds == {"empty", "interim", "final"}

VARIABLES
    lineText,
    lineKind,
    fading,
    pendingTimers,
    fadeOwner,
    staleErase

vars == <<lineText, lineKind, fading, pendingTimers, fadeOwner, staleErase>>

Init ==
    /\ lineText = [i \in Slots |-> Empty]
    /\ lineKind = [i \in Slots |-> "empty"]
    /\ fading = [i \in Slots |-> FALSE]
    /\ pendingTimers = [i \in Slots |-> {}]
    /\ fadeOwner = [i \in Slots |-> NoTimer]
    /\ staleErase = FALSE

ShowInterim(i, text) ==
    /\ i \in Slots
    /\ text \in InterimTexts
    /\ lineText' = [lineText EXCEPT ![i] = text]
    /\ lineKind' = [lineKind EXCEPT ![i] = "interim"]
    /\ fading' = [fading EXCEPT ![i] = FALSE]
    /\ fadeOwner' = [fadeOwner EXCEPT ![i] = NoTimer]
    /\ UNCHANGED <<pendingTimers, staleErase>>

ShowFinal(i, text) ==
    /\ i \in Slots
    /\ text \in FinalTexts
    /\ lineText' = [lineText EXCEPT ![i] = text]
    /\ lineKind' = [lineKind EXCEPT ![i] = "final"]
    /\ fading' = [fading EXCEPT ![i] = FALSE]
    /\ fadeOwner' = [fadeOwner EXCEPT ![i] = NoTimer]
    /\ UNCHANGED <<pendingTimers, staleErase>>

SoftClear(i, timer) ==
    /\ i \in Slots
    /\ timer \in TimerIds
    /\ timer \notin pendingTimers[i]
    /\ pendingTimers' = [pendingTimers EXCEPT ![i] = @ \cup {timer}]
    /\ fading' = [fading EXCEPT ![i] = TRUE]
    /\ fadeOwner' = [fadeOwner EXCEPT ![i] = timer]
    /\ UNCHANGED <<lineText, lineKind, staleErase>>

HardClear(i) ==
    /\ i \in Slots
    /\ lineText' = [lineText EXCEPT ![i] = Empty]
    /\ lineKind' = [lineKind EXCEPT ![i] = "empty"]
    /\ fading' = [fading EXCEPT ![i] = FALSE]
    /\ fadeOwner' = [fadeOwner EXCEPT ![i] = NoTimer]
    /\ UNCHANGED <<pendingTimers, staleErase>>

FireCurrentTimer(i, timer) ==
    /\ i \in Slots
    /\ timer \in pendingTimers[i]
    /\ timer = fadeOwner[i]
    /\ fading[i]
    /\ pendingTimers' = [pendingTimers EXCEPT ![i] = @ \ {timer}]
    /\ lineText' = [lineText EXCEPT ![i] = Empty]
    /\ lineKind' = [lineKind EXCEPT ![i] = "empty"]
    /\ fading' = [fading EXCEPT ![i] = FALSE]
    /\ fadeOwner' = [fadeOwner EXCEPT ![i] = NoTimer]
    /\ UNCHANGED staleErase

FireStaleTimer(i, timer) ==
    /\ i \in Slots
    /\ timer \in pendingTimers[i]
    /\ timer # fadeOwner[i]
    /\ pendingTimers' = [pendingTimers EXCEPT ![i] = @ \ {timer}]
    /\ UNCHANGED <<lineText, lineKind, fading, fadeOwner>>
    /\ staleErase' = (staleErase \/ (lineText[i] # Empty /\ lineText'[i] = Empty))

Next ==
    \/ \E i \in Slots, text \in InterimTexts: ShowInterim(i, text)
    \/ \E i \in Slots, text \in FinalTexts: ShowFinal(i, text)
    \/ \E i \in Slots, timer \in TimerIds: SoftClear(i, timer)
    \/ \E i \in Slots: HardClear(i)
    \/ \E i \in Slots, timer \in TimerIds: FireCurrentTimer(i, timer)
    \/ \E i \in Slots, timer \in TimerIds: FireStaleTimer(i, timer)

Spec == Init /\ [][Next]_vars

TypeOK ==
    /\ lineText \in [Slots -> TextValues]
    /\ lineKind \in [Slots -> Kinds]
    /\ fading \in [Slots -> BOOLEAN]
    /\ pendingTimers \in [Slots -> SUBSET TimerIds]
    /\ fadeOwner \in [Slots -> (TimerIds \cup {NoTimer})]
    /\ staleErase \in BOOLEAN

LineStateConsistent ==
    \A i \in Slots:
        /\ (lineKind[i] = "empty") <=> (lineText[i] = Empty)
        /\ (lineKind[i] = "interim" => lineText[i] \in InterimTexts)
        /\ (lineKind[i] = "final" => lineText[i] \in FinalTexts)

NoStaleTimerErase == ~staleErase

===============================================================