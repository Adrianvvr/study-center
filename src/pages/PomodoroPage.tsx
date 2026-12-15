import PomodoroTimer from '../components/pomodoro/PomodoroTimer'
import PomodoroSettings from '../components/pomodoro/PomodoroSettings'

export default function PomodoroPage(): React.JSX.Element {
  return (
    <div className="space-y-3 pb-6 sm:space-y-5 sm:pb-12">
      <div className="on-wallpaper px-3 py-1.5 sm:py-2">
        <h1 className="text-xl font-semibold sm:text-2xl">Pomodoro</h1>
      </div>
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <PomodoroTimer />
        <PomodoroSettings />
      </div>
    </div>
  )
}
