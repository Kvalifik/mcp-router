async function confirmAction(dialog, target) {
  // Keep the warning and button text fixed. Untrusted names are single-line
  // labels next to the exact identifiers verified on the selected grant.
  const label = value => String(value ?? '').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, ' ').slice(0, 100);
  const restore = target.action === 'restore_site_backup';
  if (!restore && target.action !== 'archive_topic') return false;
  const created = new Date(target.backupCreatedOn);
  const detail = restore
    ? ['Webflow will replace the entire site and lock it until the restore finishes.',
       'Project  ' + label(target.project), 'Site ID  ' + label(target.siteId), 'Backup ID  ' + label(target.backupId),
       Number.isFinite(created.getTime()) ? 'Created  ' + created.toLocaleString() : '']
    : ['All prompts in this topic will stop running. Webflow cannot undo this through MCP.',
       'Topic  ' + label(target.topicName), 'Topic ID  ' + target.topicId,
       'Brand ID  ' + target.brandId, 'Workspace ID  ' + target.workspaceId];
  const signal = AbortSignal.timeout(60_000);
  const {response} = await dialog.showMessageBox({
    type:'warning', title:'MCP Router', message:restore ? 'Restore the entire site?' : 'Archive the topic and all its prompts?',
    detail:detail.join('\n'), buttons:['Cancel', restore ? 'Restore site' : 'Archive topic'],
    defaultId:0, cancelId:0, noLink:true, signal
  });
  return !signal.aborted && response === 1;
}

module.exports = { confirmAction };
