import { dismissDialog } from '../../lib/dialogMotion.js';
import { Dialog } from '../UI/Controls';
import { useId } from 'react';
import { GoLock } from 'react-icons/go';
import { hintStages } from '../../lib/chatHints';
import styles from './HintSteps.module.css';

export default function HintSteps({ stage, locked, reviewLabel, dialogRef, onSelect, onLock }) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <div className={styles.steps}>
      {reviewLabel && <p className={styles.review}>{reviewLabel}</p>}
      <div role="group" aria-label="힌트 단계" className={styles.track}>
        {hintStages.map(({ name }, index) => {
          const value = index + 1;
          const confirm = value === 5 && stage !== 5;
          return (
            <button type="button" key={value} className={styles.step}
              aria-label={`${value}단계 ${name}`} aria-pressed={value === stage}
              aria-haspopup={confirm ? 'dialog' : undefined}
              onClick={() => confirm ? dialogRef.current.showModal() : onSelect(value)}>
              <span aria-hidden="true">{value}</span>
              <span>{name}{confirm && <GoLock aria-hidden="true" />}</span>
            </button>
          );
        })}
      </div>
      {stage === 5 && <div className={styles.notice}>
        정답 공개 중 <button type="button" onClick={onLock}>다시 가리기</button>
      </div>}
      {locked && <p className={styles.notice}>지난번 5단계까지 봤어요. 정답은 다시 열 때까지 가려져요.</p>}
      <Dialog size="small" ref={dialogRef} onCancel={dismissDialog} aria-labelledby={titleId} aria-describedby={descriptionId} className={styles.dialog}>
        <h2 id={titleId}>정답을 열까요?</h2>
        <p id={descriptionId}>이 대화의 완성 코드와 가려진 이전 답변을 볼 수 있어요.</p>
        <div>
          <button type="button" onClick={dismissDialog}>취소</button>
          <button type="button" className={styles.confirm} onClick={() => {
            dialogRef.current.close();
            onSelect(5);
          }}>정답 열기</button>
        </div>
      </Dialog>
    </div>
  );
}
