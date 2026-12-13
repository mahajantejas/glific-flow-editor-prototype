// Asked before deleting a step whose answer other steps still use. Going ahead leaves those uses as red chips, never as silent text.
import { t } from 'i18next';
import { humanise, usersOf } from '../../../common/SavedInfo';
import { DEFS } from '../../../common/StepRegistry';
import { SavedInfoText } from '../../../components/UI/SavedInfo';
import { Button, Dialog } from '../../../components/UI/UI';
import { useStore } from '../../../store/FlowStore';

export const DeleteUsedStep = () => {
  const id = useStore((s) => s.pendingRemove);
  const flow = useStore((s) => s.flow);
  const assets = useStore((s) => s.assets);
  if (!id) return null;
  const users = usersOf(flow, id, assets);
  const names = [...new Set(users.flatMap((u) => u.names))].map(humanise);
  const close = () => useStore.setState({ pendingRemove: null });
  const jump = (nodeId: string) => { close(); useStore.getState().select(nodeId, true); };
  return (
    <Dialog open onClose={close} title={t('Other steps use what this step saves')}
      footer={<><Button size="sm" variant="tertiary" onPress={close}>{t('Keep the step')}</Button><Button size="sm" variant="danger" onPress={() => { useStore.getState().removeNode(id); close(); }} data-testid="delete-used-confirm">{t('Delete anyway')}</Button></>}>
      <div className="text-[13px]" data-testid="delete-used">
        <p>{t('“{{names}}” is used in these steps. If you delete this step, they will show a red chip until you choose something else.', { names: names.join(', ') })}</p>
        <ul className="mt-2 flex flex-col gap-1">
          {users.map(({ node }) => (
            <li key={node.id}><button type="button" className="flex w-full items-center gap-2 rounded-lg border border-line px-2 py-1.5 text-left hover:bg-hover" onClick={() => jump(node.id)}><span className="font-medium">{DEFS[node.type].title}</span><span className="font-mono text-[11px] text-mute">#{node.id}</span><span className="min-w-0 flex-1 truncate text-mute"><SavedInfoText text={DEFS[node.type].summary(node.config)} small /></span></button></li>
          ))}
        </ul>
      </div>
    </Dialog>
  );
};
